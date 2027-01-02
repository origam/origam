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
  DeploymentStatus,
  EditorSubType,
  IApiTabData,
  IApiTreeNode,
  IArchitectApi,
  IDeleteGroupResult,
  IMenuItemInfo,
  INodeLoadData,
  NodeLevelType,
} from '@api/IArchitectApi';
import { IEditorNode } from '@components/editorTabView/EditorTabViewState';
import { EditorData } from '@components/modelTree/EditorData';
import { RootStore } from '@stores/RootStore';
import { action, observable, when } from 'mobx';

export class TreeNode implements IEditorNode {
  private architectApi: IArchitectApi;

  constructor(
    apiNode: IApiTreeNode,
    private rootStore: RootStore,
    public parent: TreeNode | null = null,
  ) {
    this.architectApi = rootStore.architectApi;
    this.id = apiNode.id;
    this.origamId = apiNode.origamId;
    this.nodeText = apiNode.nodeText;
    this.isNonPersistentItem = apiNode.isNonPersistentItem;
    this.editorType = apiNode.defaultEditor;
    this.childrenIds = apiNode.childrenIds;
    this.iconUrl = apiNode.iconUrl;
    this.itemType = apiNode.itemType;
    this.itemTypeName = apiNode.itemTypeName;
    this.isCurrentVersion = apiNode.isCurrentVersion;
    this.deploymentStatus = apiNode.deploymentStatus;
    this.nodeLevelType = apiNode.nodeLevelType ?? 'Item';
    this.isInActivePackage = apiNode.isInActivePackage ?? true;
    this.isFileDirty = apiNode.isFileDirty ?? false;
    this.isFolder = apiNode.isFolder ?? false;
    this.isMandatoryField = apiNode.isMandatoryField ?? false;
    this.role = apiNode.role;
    this.canDrag = apiNode.canDrag ?? false;
    this.children = apiNode.children
      ? apiNode.children.map(child => new TreeNode(child, this.rootStore, this))
      : [];
    this.childrenInitialized =
      (apiNode.hasChildNodes && this.children.length > 0) || !apiNode.hasChildNodes;
  }

  id: string;
  origamId: string;
  nodeText: string;
  @observable accessor childrenInitialized: boolean;
  isNonPersistentItem: boolean;
  editorType: EditorSubType;
  @observable.shallow accessor children: TreeNode[] = [];
  childrenIds: string[];
  iconUrl?: string;
  itemType?: string;
  itemTypeName?: string;
  isCurrentVersion?: boolean;
  deploymentStatus?: DeploymentStatus;
  nodeLevelType: NodeLevelType;
  isInActivePackage: boolean;
  isFileDirty: boolean;
  isFolder: boolean;
  isMandatoryField: boolean;
  role?: string;
  canDrag: boolean;

  @observable accessor isLoading: boolean = false;
  @observable accessor contextMenuItems: IMenuItemInfo[] = [];

  get newTypeMenuItems() {
    return this.contextMenuItems.filter(item => !item.name);
  }

  get unusedParameterNames() {
    const names = this.contextMenuItems
      .map(item => item.name)
      .filter((name): name is string => !!name);
    return [...new Set(names)];
  }

  parameterMenuItems(name: string) {
    return this.contextMenuItems.filter(item => item.name === name);
  }

  get isExpanded() {
    return this.rootStore.uiState.isExpanded(this.id);
  }

  get canExpand() {
    return this.children.length > 0 || !this.childrenInitialized;
  }

  get isDeploymentVersion() {
    return this.itemType === 'Origam.Schema.DeploymentModel.DeploymentVersion';
  }

  get isUpdateScriptActivity() {
    return this.itemType === 'Origam.Schema.DeploymentModel.ServiceCommandUpdateScriptActivity';
  }

  get isDataEntity() {
    return (
      this.itemType === 'Origam.Schema.EntityModel.TableMappingItem' ||
      this.itemType === 'Origam.Schema.EntityModel.DetachedEntity'
    );
  }

  get canCreateLocalizationChildEntity() {
    return this.itemType === 'Origam.Schema.EntityModel.TableMappingItem';
  }

  get isDataEntityColumn() {
    return (
      this.itemType === 'Origam.Schema.EntityModel.FieldMappingItem' ||
      this.itemType === 'Origam.Schema.EntityModel.DetachedField' ||
      this.itemType === 'Origam.Schema.EntityModel.AggregatedColumn' ||
      this.itemType === 'Origam.Schema.EntityModel.FunctionCall' ||
      this.itemType === 'Origam.Schema.EntityModel.LookupField'
    );
  }

  get isScreen() {
    return this.itemType === 'Origam.Schema.GuiModel.FormControlSet';
  }

  get isScreenSection() {
    return this.itemType === 'Origam.Schema.GuiModel.PanelControlSet';
  }

  get isDataStructure() {
    return this.itemType === 'Origam.Schema.EntityModel.DataStructure';
  }

  get isDataStructureFilterSet() {
    return this.itemType === 'Origam.Schema.EntityModel.DataStructureFilterSet';
  }

  get canCreateFolder() {
    return this.nodeLevelType === 'Provider' || this.isFolder;
  }

  get isSequentialWorkflow() {
    return this.itemType === 'Origam.Schema.WorkflowModel.Workflow';
  }

  get isDataConstant() {
    return this.itemType === 'Origam.Schema.EntityModel.DataConstant';
  }

  get hasSpecificRole() {
    return !!this.role && this.role !== '*';
  }

  *loadChildren(): Generator<Promise<any>, void, any> {
    if (this.isLoading) {
      yield when(() => !this.isLoading);
      return;
    }
    this.isLoading = true;
    try {
      const nodes = yield this.architectApi.getNodeChildren(this);
      this.setChildren(nodes);
    } catch (error) {
      if (!this.childrenInitialized) {
        this.rootStore.uiState.setExpanded(this.id, false);
      }
      throw error;
    } finally {
      this.isLoading = false;
    }
    yield* this.rootStore.modelTreeState.restoreExpandedChildren();
  }

  @action
  setChildren(nodes: IApiTreeNode[]) {
    this.children = nodes.map(node => new TreeNode(node, this.rootStore, this));
    this.childrenInitialized = true;
  }

  *toggle() {
    if (this.isExpanded) {
      this.collapse();
    } else {
      this.rootStore.uiState.setExpanded(this.id, true);
      if (!this.childrenInitialized) {
        yield* this.loadChildren();
      }
      yield* this.rootStore.modelTreeState.restoreExpandedChildren();
    }
    yield;
  }

  private collapse() {
    const nodeIds = new Set<string>();
    const collect = (node: TreeNode) => {
      nodeIds.add(node.id);
      node.children.forEach(collect);
    };
    collect(this);
    this.rootStore.uiState.collapseNodes(nodeIds);
  }

  *delete() {
    const editorTabViewState = this.rootStore.editorTabViewState;
    if (this.isFolder) {
      const result = (yield this.architectApi.deleteGroup(this.origamId)) as IDeleteGroupResult;
      yield* editorTabViewState.closeEditorsByOrigamIds(result.deletedSchemaItemIds)();
    } else {
      yield this.architectApi.deleteSchemaItem(this.origamId);
      yield* editorTabViewState.closeEditorsByOrigamIds([this.origamId])();
    }
    if (this.parent) {
      yield* this.parent.loadChildren.bind(this.parent)();
    }
  }

  rename(name: string) {
    return function* (this: TreeNode): Generator<Promise<any>, void, any> {
      const renamedNode: IApiTreeNode = yield this.architectApi.renameGroup(this, name);
      const wasExpanded = this.isExpanded;
      if (this.parent) {
        yield* this.parent.loadChildren.bind(this.parent)();
      }
      if (wasExpanded) {
        this.rootStore.uiState.setExpanded(renamedNode.id, true);
        yield* this.rootStore.modelTreeState.restoreExpandedChildren();
      }
      this.rootStore.modelTreeState.highlightNode(renamedNode.id);
    }.bind(this);
  }

  *getMenuItems() {
    this.contextMenuItems = yield this.architectApi.getMenuItems(this);
  }

  *setVersionCurrent() {
    yield this.architectApi.setVersionCurrent(this.origamId);
    yield* this.rootStore.packagesState.reloadPackages();
    if (this.parent) {
      yield* this.parent.loadChildren.bind(this.parent)();
    }
  }

  createNode(typeName: string, name?: string | null) {
    return function* (this: TreeNode): Generator<Promise<any>, void, any> {
      const apiTabData: IApiTabData = yield this.architectApi.createNode(this, typeName, name);
      const editorData = new EditorData(apiTabData, this);
      this.rootStore.editorTabViewState.openEditor(editorData);
      yield* this.loadChildren.bind(this)();
      this.rootStore.uiState.setExpanded(this.id, true);
    }.bind(this);
  }

  createGroup(name: string) {
    return function* (this: TreeNode): Generator<Promise<any>, void, any> {
      const createdNode: IApiTreeNode = yield this.architectApi.createGroup(this, name);
      yield* this.loadChildren.bind(this)();
      this.rootStore.uiState.setExpanded(this.id, true);
      this.rootStore.modelTreeState.highlightNode(createdNode.id);
    }.bind(this);
  }
}

// TreeNode.id is a composite ui key, the api expects the origam id.
export function toNodeRef(node: TreeNode): INodeLoadData {
  return {
    id: node.origamId,
    nodeText: node.nodeText,
    isNonPersistentItem: node.isNonPersistentItem,
  };
}
