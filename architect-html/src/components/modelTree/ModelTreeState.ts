/*
Copyright 2005 - 2025 Advantage Solutions, s. r. o. 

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

import {
  IApiTreeNode,
  IArchitectApi,
  IExpandedChildrenResult,
  IPackagesInfo,
  ISearchResult,
} from '@api/IArchitectApi';
import { TreeNode, toNodeRef } from '@components/modelTree/TreeNode';
import { TreeTransferState } from '@components/modelTree/TreeTransferState';
import { RootStore } from '@stores/RootStore';
import { action, computed, flow, observable } from 'mobx';

const EXPANSION_BATCH_SIZE = 64;

export class ModelTreeState {
  @observable accessor modelNodes: TreeNode[] = [];
  @observable accessor packagesInfo: IPackagesInfo | null = null;
  @observable accessor highlightedNodeId: string | null = null;
  @observable accessor highlightToken: number = 0;
  @observable accessor selectedNodeId: string | null = null;
  readonly transfer: TreeTransferState;
  private architectApi: IArchitectApi;
  private loadGeneration = 0;
  private expansionLoad: { generation: number; promise: Promise<void> } | null = null;

  constructor(private rootStore: RootStore) {
    this.architectApi = this.rootStore.architectApi;
    this.transfer = new TreeTransferState(rootStore);
  }

  @action
  selectNode(node: TreeNode | null) {
    this.selectedNodeId = node?.id ?? null;
  }

  get selectedNode(): TreeNode | null {
    return this.findNodeById(this.selectedNodeId ?? undefined);
  }

  get visibleNodes(): TreeNode[] {
    const result: TreeNode[] = [];
    const collect = (nodes: TreeNode[]) => {
      for (const node of nodes) {
        result.push(node);
        if (node.isExpanded) {
          collect(node.children);
        }
      }
    };
    collect(this.modelNodes);
    return result;
  }

  @computed
  get activePackageName(): string | null {
    if (!this.packagesInfo) {
      return null;
    }
    const activePackage = this.packagesInfo.packages.find(
      pkg => pkg.id === this.packagesInfo!.activePackageId,
    );
    return activePackage?.name ?? null;
  }

  *loadPackageNodes({ restoreExpansion = true } = {}): Generator<Promise<any>, void, any> {
    const generation = ++this.loadGeneration;
    const packagesInfo = yield this.architectApi.getPackages();
    const apiNodes = yield this.architectApi.getTopModelNodes();
    if (generation !== this.loadGeneration) {
      return;
    }
    this.rootStore.uiState.selectTreePackage(packagesInfo.activePackageId ?? undefined);
    this.packagesInfo = packagesInfo;
    this.modelNodes = apiNodes.map((node: IApiTreeNode) => new TreeNode(node, this.rootStore));
    this.selectedNodeId = null;
    this.transfer.clear();
    if (restoreExpansion) {
      yield* this.restoreExpandedChildren();
    }
  }

  *restoreExpandedChildren(): Generator<Promise<any>, void, any> {
    const generation = this.loadGeneration;
    if (this.expansionLoad?.generation === generation) {
      yield this.expansionLoad.promise;
      return;
    }
    const load = {
      generation,
      promise: flow(this.restoreExpandedBatches.bind(this))(generation),
    };
    this.expansionLoad = load;
    try {
      yield load.promise;
    } finally {
      if (this.expansionLoad === load) {
        this.expansionLoad = null;
      }
    }
  }

  private *restoreExpandedBatches(generation: number): Generator<Promise<any>, void, any> {
    const errors: string[] = [];
    while (generation === this.loadGeneration && this.packagesInfo?.activePackageId) {
      const pending = this.visibleNodes
        .filter(node => node.isExpanded && !node.childrenInitialized && !node.isLoading)
        .slice(0, EXPANSION_BATCH_SIZE);
      if (pending.length === 0) {
        break;
      }
      for (const node of pending) {
        node.isLoading = true;
      }
      try {
        const results: IExpandedChildrenResult[] = yield this.architectApi.restoreExpandedChildren({
          packageId: this.packagesInfo.activePackageId,
          nodes: pending.map(toNodeRef),
          expandedNodeIds: this.rootStore.uiState.expandedNodes.slice(),
        });
        if (generation !== this.loadGeneration) {
          return;
        }
        // Parents precede children, so index newly created children as each result arrives.
        const nodesById = new Map(this.visibleNodes.map(node => [node.id, node]));
        for (const result of results) {
          const node = nodesById.get(result.id);
          if (!node) {
            continue;
          }
          if (result.error) {
            this.rootStore.uiState.setExpanded(node.id, false);
            errors.push(result.error);
            continue;
          }
          if (!node.childrenInitialized) {
            node.setChildren(result.children);
          }
          for (const child of node.children) {
            nodesById.set(child.id, child);
          }
        }
      } catch (error) {
        if (generation === this.loadGeneration) {
          throw error;
        }
        return;
      } finally {
        for (const node of pending) {
          node.isLoading = false;
        }
      }
      // Yield between batches so input and rendering can run during restoration.
      yield new Promise<void>(resolve => window.setTimeout(resolve, 0));
    }
    if (generation === this.loadGeneration && errors.length > 0) {
      throw new Error([...new Set(errors)].join('\n'));
    }
  }

  findNodeById(nodeId: string | undefined): TreeNode | null {
    return this.findNodeByIdRecursively(nodeId, this.modelNodes);
  }

  highlightNode(nodeId: string | undefined): void {
    const targetNode = this.findNodeByIdRecursively(nodeId, this.modelNodes);
    this.highlightedNodeId = targetNode ? targetNode.id : null;
    this.highlightToken += 1;
  }

  *expandAndHighlightSchemaItem(args: {
    parentNodeIds: string[];
    schemaItemId: string;
  }): Generator<Promise<any>, void, any> {
    this.highlightedNodeId = null;

    let currentNodes = this.modelNodes;
    for (const parentId of args.parentNodeIds) {
      const parentNode = this.findNodeByIdRecursively(parentId, currentNodes);
      if (!parentNode) {
        break;
      }
      this.rootStore.uiState.setExpanded(parentNode.id, true);
      if (!parentNode.childrenInitialized) {
        yield* parentNode.loadChildren.bind(parentNode)();
      }
      currentNodes = parentNode.children;
    }

    this.highlightNode(args.schemaItemId);
  }

  *revealSchemaItem(schemaItemId: string): Generator<Promise<any>, void, any> {
    const result: ISearchResult = yield this.architectApi.locateSchemaItem(schemaItemId);
    this.rootStore.sideBarTabViewState.showModelTree();
    yield* this.expandAndHighlightSchemaItem({
      parentNodeIds: result.parentNodeIds ?? [],
      schemaItemId,
    });
  }

  *reloadParentOf(
    origamId: string,
    fallbackParent: TreeNode | null,
  ): Generator<Promise<any>, void, any> {
    const parent = this.findNodeById(origamId)?.parent ?? fallbackParent;
    if (parent) {
      yield* parent.loadChildren();
    }
  }

  private findNodeByIdRecursively(nodeId: string | undefined, nodes: TreeNode[]): TreeNode | null {
    if (!nodeId) {
      return null;
    }
    for (const node of nodes) {
      if (
        node.id === nodeId ||
        node.origamId === nodeId ||
        (node.isNonPersistentItem && node.nodeText === nodeId)
      ) {
        return node;
      }
      const foundNode = this.findNodeByIdRecursively(nodeId, node.children);
      if (foundNode) {
        return foundNode;
      }
    }
    return null;
  }
}
