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

import { expect, test, type Page, type Route } from '@support/fixtures';

const PACKAGE_ID = 'f17329d6-3143-420a-a2e6-30e431eea51d';
const RESTORE_URL = '**/Model/RestoreExpandedChildren';

function node(origamId: string, nodeText: string, hasChildNodes = true) {
  return {
    origamId,
    id: origamId + nodeText,
    nodeText,
    hasChildNodes,
    isNonPersistentItem: false,
    defaultEditor: null,
    childrenIds: [],
    nodeLevelType: 'Item',
  };
}

type TestNode = ReturnType<typeof node>;
type ChildrenResult = { id: string; children: TestNode[]; error?: string };
const provider = { ...node('provider', 'Entities'), nodeLevelType: 'Provider' };
const category = {
  ...node('category', 'Data'),
  nodeLevelType: 'Category',
  children: [provider],
};

async function mockModel(page: Page, expanded: string[]) {
  await page.addInitScript(ids => {
    localStorage.setItem('treeExpandedNodes', JSON.stringify(ids));
    const original = Storage.prototype.setItem;
    (window as any).expansionWrites = 0;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'treeExpandedNodes') {
        (window as any).expansionWrites++;
      }
      return original.call(this, key, value);
    };
  }, expanded);
  await page.route('**/Package/GetAll', route =>
    route.fulfill({
      json: {
        activePackageId: PACKAGE_ID,
        packages: [{ id: PACKAGE_ID, name: 'Test Model', version: '1.0' }],
      },
    }),
  );
  await page.route('**/Package/CheckVersion', route => route.fulfill({ json: [] }));
  await page.route('**/Package/SetActive', route => route.fulfill({ status: 200 }));
  await page.route('**/Model/GetTopNodes', route => route.fulfill({ json: [category] }));
  await page.route('**/Tab/GetOpen', route => route.fulfill({ json: [] }));
}

function trackChildRequests(page: Page) {
  const requests: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/Model/GetChildren') {
      requests.push(request.url());
    }
  });
  return requests;
}

async function fulfillBatch(route: Route, results: ChildrenResult[]) {
  const body = route.request().postDataJSON();
  expect(body.packageId).toBe(PACKAGE_ID);
  expect(body.nodes.length).toBeGreaterThan(0);
  expect(body.nodes.length).toBeLessThanOrEqual(64);
  await route.fulfill({ json: results });
}

test.describe('Model tree expanded-state restoration', () => {
  test('restores several levels in one request without rewriting saved state', async ({ page }) => {
    const folder = node('folder', 'Folder');
    const entity = node('entity', 'Entity');
    const leaf = node('field', 'Field', false);
    const expanded = [category.id, provider.id, folder.id, entity.id, 'stale-node'];
    await mockModel(page, expanded);
    const childRequests = trackChildRequests(page);
    let batches = 0;
    await page.route(RESTORE_URL, async route => {
      batches++;
      expect(route.request().postDataJSON().expandedNodeIds).toEqual(expanded);
      await fulfillBatch(route, [
        { id: provider.id, children: [folder] },
        { id: folder.id, children: [entity] },
        { id: entity.id, children: [leaf] },
      ]);
    });
    await page.goto('/');
    await expect(page.getByTestId('tree-node-Field')).toBeVisible();
    expect(batches).toBe(1);
    expect(childRequests).toEqual([]);
    expect(await page.evaluate(() => (window as any).expansionWrites)).toBe(0);
    expect(
      await page.evaluate(() => JSON.parse(localStorage.getItem('treeExpandedNodes')!)),
    ).toEqual(expanded);
  });

  test('restores more than one batch and leaves collapsed descendants unloaded', async ({
    page,
  }) => {
    const branches = Array.from({ length: 130 }, (_, i) => node(`branch-${i}`, `Branch ${i}`));
    const results: ChildrenResult[] = [
      { id: provider.id, children: branches },
      ...branches.map((branch, i) => ({
        id: branch.id,
        children: [node(`leaf-${i}`, `Leaf ${i}`, false), node(`closed-${i}`, `Closed ${i}`)],
      })),
    ];
    await mockModel(page, [category.id, provider.id, ...branches.map(branch => branch.id)]);
    const childRequests = trackChildRequests(page);
    let batches = 0;
    await page.route(RESTORE_URL, async route => {
      const batch = results.slice(batches * 64, (batches + 1) * 64);
      batches++;
      await fulfillBatch(route, batch);
    });
    await page.goto('/');
    await expect(page.getByTestId('tree-node-Leaf 129')).toHaveCount(1);
    expect(batches).toBe(3);
    expect(childRequests).toEqual([]);
    expect(await page.evaluate(() => (window as any).expansionWrites)).toBe(0);
    await expect(page.getByTestId('tree-toggle-Closed 129')).toHaveText('▶');
  });

  test('keeps restored branches usable when another branch fails and permits retry', async ({
    page,
  }) => {
    const broken = node('broken', 'Broken');
    const healthy = node('healthy', 'Healthy');
    await mockModel(page, [category.id, provider.id, broken.id, healthy.id]);
    let batches = 0;
    await page.route(RESTORE_URL, async route => {
      batches++;
      await fulfillBatch(route, [
        { id: provider.id, children: [broken, healthy] },
        { id: broken.id, children: [], error: 'The branch is broken.' },
        { id: healthy.id, children: [node('leaf', 'Healthy Leaf', false)] },
      ]);
    });
    await page.route('**/Model/GetChildren*', route =>
      route.fulfill({
        json: [node('retry-leaf', 'Retry Leaf', false)],
      }),
    );
    await page.goto('/');
    await expect(page.getByText(/The branch is broken\./)).toBeVisible();
    await page.getByRole('button', { name: 'Ok', exact: true }).click();
    await expect(page.getByTestId('tree-node-Healthy Leaf')).toBeVisible();
    await expect(page.getByTestId('tree-toggle-Broken')).toHaveText('▶');
    await page.getByTestId('tree-toggle-Broken').click();
    await expect(page.getByTestId('tree-node-Retry Leaf')).toBeVisible();
    expect(batches).toBe(1);
  });

  test('does not reopen a branch collapsed while restoration is in flight', async ({ page }) => {
    await mockModel(page, [category.id, provider.id]);
    let release!: () => void;
    const gate = new Promise<void>(resolve => {
      release = resolve;
    });
    let requested!: () => void;
    const started = new Promise<void>(resolve => {
      requested = resolve;
    });
    await page.route(RESTORE_URL, async route => {
      requested();
      await gate;
      await fulfillBatch(route, [
        { id: provider.id, children: [node('leaf', 'Late Leaf', false)] },
      ]);
    });
    await page.goto('/');
    await started;
    await page.getByTestId('tree-toggle-Data').click();
    const completed = page.waitForResponse(response =>
      response.url().endsWith('/Model/RestoreExpandedChildren'),
    );
    release();
    await completed;
    await expect(page.getByTestId('tree-toggle-Data')).toHaveText('▶');
    await expect(page.getByTestId('tree-node-Late Leaf')).toHaveCount(0);
  });
  test('remembers expansion separately when switching packages', async ({ page }) => {
    await mockModel(page, [category.id, provider.id]);
    const otherPackageId = '00000000-0000-0000-0000-000000000002';
    let activePackageId = PACKAGE_ID;
    await page.route('**/Package/GetAll', route =>
      route.fulfill({
        json: {
          activePackageId,
          packages: [
            { id: PACKAGE_ID, name: 'Test Model', version: '1.0' },
            { id: otherPackageId, name: 'Other Model', version: '1.0' },
          ],
        },
      }),
    );
    await page.route('**/Package/SetActive', async route => {
      activePackageId = route.request().postDataJSON().id;
      await route.fulfill({ status: 200 });
    });
    let batches = 0;
    await page.route(RESTORE_URL, async route => {
      batches++;
      await fulfillBatch(route, [
        { id: provider.id, children: [node('leaf', 'Initial Leaf', false)] },
      ]);
    });
    await page.goto('/');
    await expect(page.getByTestId('tree-node-Initial Leaf')).toBeVisible();
    await page.getByText('Packages', { exact: true }).click();
    await page.getByTestId('package-Other Model').dblclick();
    await expect(page.getByTestId('tree-package-name')).toHaveText('Other Model');
    await expect(page.getByTestId('tree-toggle-Data')).toHaveText('▶');
    expect(batches).toBe(1);
    expect(
      await page.evaluate(() => JSON.parse(localStorage.getItem('treeExpandedNodes')!)),
    ).toEqual([]);
    await page.getByTestId('tree-toggle-Data').click();
    await expect(page.getByTestId('tree-toggle-Entities')).toHaveText('▶');
    await page.getByText('Packages', { exact: true }).click();
    await page.getByTestId('package-Test Model').dblclick();
    await expect(page.getByTestId('tree-node-Initial Leaf')).toBeVisible();
    expect(batches).toBe(2);
    await page.getByText('Packages', { exact: true }).click();
    await page.getByTestId('package-Other Model').dblclick();
    await expect(page.getByTestId('tree-toggle-Data')).toHaveText('▼');
    await expect(page.getByTestId('tree-toggle-Entities')).toHaveText('▶');
    expect(batches).toBe(2);
  });

  test('reports a failed batch once and allows interactive retry', async ({ page }) => {
    await mockModel(page, [category.id, provider.id]);
    let batches = 0;
    await page.route(RESTORE_URL, async route => {
      batches++;
      await route.fulfill({ status: 420, json: { message: 'Restoration failed.' } });
    });
    await page.route('**/Model/GetChildren*', route =>
      route.fulfill({
        json: [node('retry', 'Recovered Leaf', false)],
      }),
    );
    await page.goto('/');
    await expect(page.getByText(/Restoration failed\./)).toBeVisible();
    await page.getByRole('button', { name: 'Ok', exact: true }).click();
    await page.getByTestId('tree-toggle-Entities').click();
    await page.getByTestId('tree-toggle-Entities').click();
    await expect(page.getByTestId('tree-node-Recovered Leaf')).toBeVisible();
    expect(batches).toBe(1);
  });
  test('restores the selected package after restart when another package was last used', async ({
    page,
  }) => {
    await mockModel(page, []);
    const expanded = [category.id, provider.id];
    await page.addInitScript(
      ({ packageId, expanded }) => {
        localStorage.setItem(
          'treeExpansionState',
          JSON.stringify({
            version: 1,
            activePackageId: '00000000-0000-0000-0000-000000000002',
            packages: { [packageId]: expanded, '00000000-0000-0000-0000-000000000002': [] },
          }),
        );
      },
      { packageId: PACKAGE_ID, expanded },
    );
    await page.route(RESTORE_URL, async route => {
      expect(route.request().postDataJSON().expandedNodeIds).toEqual(expanded);
      await fulfillBatch(route, [
        { id: provider.id, children: [node('leaf', 'Saved Leaf', false)] },
      ]);
    });
    await page.goto('/');
    await expect(page.getByTestId('tree-node-Saved Leaf')).toBeVisible();
  });

  test('collapsing a loaded subtree persists expansion only once', async ({ page }) => {
    const folder = node('folder', 'Folder');
    await mockModel(page, [category.id, provider.id, folder.id]);
    await page.route(RESTORE_URL, async route =>
      fulfillBatch(route, [
        { id: provider.id, children: [folder] },
        { id: folder.id, children: [node('leaf', 'Leaf', false)] },
      ]),
    );
    await page.goto('/');
    await expect(page.getByTestId('tree-node-Leaf')).toBeVisible();
    await page.getByTestId('tree-toggle-Data').click();
    expect(await page.evaluate(() => (window as any).expansionWrites)).toBe(1);
    const saved = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('treeExpansionState')!),
    );
    expect(saved.packages[PACKAGE_ID]).toEqual([]);
  });
});
