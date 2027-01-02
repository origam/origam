/*
Copyright 2005 - 2027 Advantage Solutions, s. r. o.

This file is part of ORIGAM (http://www.origam.org).

ORIGAM is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

ORIGAM is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with ORIGAM. If not, see <http://www.gnu.org/licenses/>.
*/

import { expect, test, type APIRequestContext } from '@support/fixtures';
import { activatePackage } from '@support/activatePackage';

interface ApiNode {
  id: string;
  origamId: string;
  nodeText: string;
  hasChildNodes: boolean;
  isNonPersistentItem: boolean;
  children?: ApiNode[];
}

interface ChildrenResult {
  id: string;
  children: ApiNode[];
  error: string | null;
}

function reference(node: ApiNode) {
  return {
    id: node.origamId,
    nodeText: node.nodeText,
    isNonPersistentItem: node.isNonPersistentItem,
  };
}

async function getChildren(request: APIRequestContext, node: ApiNode): Promise<ApiNode[]> {
  const response = await request.get('/Model/GetChildren', {
    params: reference(node),
  });
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

async function prepare(request: APIRequestContext) {
  let packages = await (await request.get('/Package/GetAll')).json();
  if (!packages.activePackageId) {
    await activatePackage(request, 'Root Menu');
    packages = await (await request.get('/Package/GetAll')).json();
  }
  const top: ApiNode[] = await (await request.get('/Model/GetTopNodes')).json();
  const provider = top
    .flatMap(node => node.children ?? [])
    .find(node => node.nodeText === 'Entities')!;
  expect(provider).toBeTruthy();
  return { packageId: packages.activePackageId as string, provider };
}

test.describe('Model tree restoration API (real backend)', () => {
  test('matches ordinary loading across levels and synthetic folders, with bounded batches', async ({
    request,
  }) => {
    const { packageId, provider } = await prepare(request);
    const queue = [provider];
    const groups: { node: ApiNode; children: ApiNode[] }[] = [];
    while (queue.length > 0 && groups.length < 70) {
      const node = queue.shift()!;
      if (!node.hasChildNodes) {
        continue;
      }
      const children = await getChildren(request, node);
      groups.push({ node, children });
      queue.push(...children);
    }
    expect(groups.length).toBeGreaterThan(64);
    const expandedNodeIds = groups.map(group => group.node.id);
    expandedNodeIds.push('a stale saved expansion');
    const response = await request.post('/Model/RestoreExpandedChildren', {
      data: {
        packageId,
        nodes: [reference(provider)],
        expandedNodeIds,
      },
    });
    expect(response.ok(), await response.text()).toBe(true);
    const results: ChildrenResult[] = await response.json();
    expect(results).toHaveLength(64);
    expect(results.map(result => result.id)).toEqual(
      groups.slice(0, 64).map(group => group.node.id),
    );
    for (const result of results) {
      expect(result.error).toBeNull();
      expect(result.children).toEqual(groups.find(group => group.node.id === result.id)!.children);
    }
    const continuation = await request.post('/Model/RestoreExpandedChildren', {
      data: {
        packageId,
        nodes: groups.slice(64).map(group => reference(group.node)),
        expandedNodeIds,
      },
    });
    expect(continuation.ok(), await continuation.text()).toBe(true);
    const remaining: ChildrenResult[] = await continuation.json();
    expect(remaining.map(result => result.id)).toEqual(
      groups.slice(64).map(group => group.node.id),
    );

    const synthetic = groups
      .flatMap(group => group.children)
      .find(node => node.isNonPersistentItem && node.hasChildNodes);
    if (synthetic) {
      const expected = await getChildren(request, synthetic);
      const syntheticResponse = await request.post('/Model/RestoreExpandedChildren', {
        data: {
          packageId,
          nodes: [reference(synthetic)],
          expandedNodeIds: [synthetic.id],
        },
      });
      expect(syntheticResponse.ok(), await syntheticResponse.text()).toBe(true);
      const [result]: ChildrenResult[] = await syntheticResponse.json();
      expect(result.children).toEqual(expected);
    }
  });

  test('does not traverse collapsed branches', async ({ request }) => {
    const { packageId, provider } = await prepare(request);
    const expected = await getChildren(request, provider);
    const response = await request.post('/Model/RestoreExpandedChildren', {
      data: {
        packageId,
        nodes: [reference(provider)],
        expandedNodeIds: [provider.id],
      },
    });
    expect(response.ok(), await response.text()).toBe(true);
    const results: ChildrenResult[] = await response.json();
    expect(results).toHaveLength(1);
    expect(results[0].children).toEqual(expected);
  });

  test('rejects a stale package and oversized batches', async ({ request }) => {
    const { packageId, provider } = await prepare(request);
    const stale = await request.post('/Model/RestoreExpandedChildren', {
      data: {
        packageId: '00000000-0000-0000-0000-000000000000',
        nodes: [reference(provider)],
        expandedNodeIds: [provider.id],
      },
    });
    expect(stale.status()).toBe(409);
    const oversized = await request.post('/Model/RestoreExpandedChildren', {
      data: {
        packageId,
        nodes: Array.from({ length: 65 }, () => reference(provider)),
        expandedNodeIds: [provider.id],
      },
    });
    expect(oversized.status()).toBe(400);
  });

  test('isolates an unreadable branch from healthy branches', async ({ request }) => {
    const { packageId, provider } = await prepare(request);
    const missing = {
      ...provider,
      origamId: '00000000-0000-0000-0000-000000000001',
      nodeText: 'Missing item',
    };
    missing.id = missing.origamId + missing.nodeText;
    const response = await request.post('/Model/RestoreExpandedChildren', {
      data: {
        packageId,
        nodes: [reference(missing), reference(provider)],
        expandedNodeIds: [missing.id, provider.id],
      },
    });
    expect(response.ok(), await response.text()).toBe(true);
    const results: ChildrenResult[] = await response.json();
    expect(results).toHaveLength(2);
    expect(results.find(result => result.id === missing.id)?.error).toBeTruthy();
    expect(results.find(result => result.id === provider.id)?.error).toBeNull();
  });
});
