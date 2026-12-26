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
  EditorType,
  IApiEditorNode,
  IApiTabData,
  IArchitectApi,
  IDatabaseResultResponse,
  IModelCheckResult,
  ISearchResult,
} from '@api/IArchitectApi';
import { AgentConnection, getAgentConnection, getCustomInstructions } from '@/ai/AiPromptApi';
import { T } from '@/main';
import { EditorData } from '@components/modelTree/EditorData';
import { TreeNode } from '@components/modelTree/TreeNode';
import { askYesNoQuestion, YesNoResult } from '@dialogs/DialogUtils';
import { EditorContainer } from '@editors/EditorContainer.tsx';
import { getEditorContainer } from '@editors/getEditorContainer.tsx';
import { ModelCheckResultsTabState } from '@components/modelCheck/ModelCheckResultsTabState.ts';
import { SearchResultsTabState } from '@components/search/SearchResultsTabState.ts';
import { FlowHandlerInput, runInFlowWithHandler } from '@errors/runInFlowWithHandler';
import { RootStore } from '@stores/RootStore';
import { observable } from 'mobx';
import { CancellablePromise } from 'mobx/dist/api/flow';

const SearchEditorId = 'SearchResultsEditor-Id';
const ModelCheckEditorId = 'ModelCheckResultsEditor-Id';
const ShowSqlEditorIdPrefix = 'ShowSqlEditor-';
const DeploymentScriptsGeneratorModuleId = 'DeploymentScriptsGeneratorModule-Id';
const AiSettingsModuleId = 'AiSettingsModule-Id';

export class EditorTabViewState {
  @observable accessor editorsContainers: EditorContainer[] = [];
  architectApi: IArchitectApi;
  runGeneratorHandled: (args: FlowHandlerInput) => CancellablePromise<any>;

  constructor(private rootStore: RootStore) {
    this.architectApi = this.rootStore.architectApi;
    this.runGeneratorHandled = runInFlowWithHandler(rootStore.errorDialogController);
  }

  *initializeOpenEditors(): Generator<Promise<unknown>, void, any> {
    const openTabsData = (yield this.architectApi.getOpenTabs()) as IApiTabData[];
    this.editorsContainers = openTabsData.map(data => this.toEditor(data)) as EditorContainer[];
    if (this.editorsContainers.length > 0) {
      this.setActiveEditor(this.editorsContainers[this.editorsContainers.length - 1].state.tabId);
    }

    if (this.rootStore.uiState.getDsGeneratorState().isOpen) {
      try {
        yield* this.openDeploymentScriptsGeneratorModule()();
      } catch (err) {
        console.error('Failed to auto-open Deployment Scripts Generator module:', err);
      }
    }

    try {
      const modelCheckState = this.rootStore.modelCheckState;
      yield* modelCheckState.loadLastResult();
      if (modelCheckState.lastResult && this.rootStore.uiState.modelCheckState.isOpen) {
        this.openModelCheckResults(modelCheckState.lastResult);
      }
    } catch (err) {
      console.error('Failed to restore the model validation results:', err);
    }
  }

  private toEditor(data: IApiTabData) {
    const treeNode = this.rootStore.modelTreeState.findNodeById(data.node.id);
    const editorData = new EditorData(data, treeNode?.parent ?? null);

    return getEditorContainer({
      editorType: editorData.editorType,
      editorData: editorData,
      architectApi: this.architectApi,
      modelTreeState: this.rootStore.modelTreeState,
      uiState: this.rootStore.uiState,
      aiToolSectionsState: this.rootStore.aiToolSectionsState,
      runGeneratorHandled: this.runGeneratorHandled,
    });
  }

  openEditorById(node: TreeNode) {
    return function* (
      this: EditorTabViewState,
    ): Generator<Promise<IApiTabData>, void, IApiTabData> {
      const apiTabData = yield this.architectApi.openTab(node.origamId);
      const editorData = new EditorData(apiTabData, node.parent);
      this.openEditor(editorData);
    }.bind(this);
  }

  openEditorByOrigamId(origamId: string) {
    return function* (
      this: EditorTabViewState,
    ): Generator<Promise<IApiTabData>, void, IApiTabData> {
      const apiTabData = yield this.architectApi.openTab(origamId);
      const treeNode =
        this.rootStore.modelTreeState.findNodeById(apiTabData.node.id) ??
        this.rootStore.modelTreeState.findNodeById(origamId);
      const editorData = new EditorData(apiTabData, treeNode?.parent ?? null);
      this.openEditor(editorData);
    }.bind(this);
  }

  reloadEditorsForOrigamIds(origamIds: string[]) {
    return function* (this: EditorTabViewState): Generator<Promise<any>, void, any> {
      const idSet = new Set(origamIds);
      const targets = this.editorsContainers.filter(
        editor => editor.state.origamId && idSet.has(editor.state.origamId),
      );
      if (targets.length === 0) {
        return;
      }

      const rebuiltByTabId = new Map<string, EditorContainer>();
      for (const editor of targets) {
        const apiTabData = (yield this.architectApi.openTab(editor.state.origamId!)) as IApiTabData;
        const rebuilt = this.toEditor(apiTabData);
        if (rebuilt) {
          rebuilt.state.isActive = editor.state.isActive;
          rebuiltByTabId.set(editor.state.tabId, rebuilt);
        }
      }

      this.editorsContainers = this.editorsContainers.map(editor => {
        const rebuilt = rebuiltByTabId.get(editor.state.tabId);
        if (!rebuilt) {
          return editor;
        }
        void editor.state.pendingChanges?.discard();
        editor.state.dispose?.();
        return rebuilt;
      });
    }.bind(this);
  }

  openDocumentationEditor(node: TreeNode) {
    return function* (
      this: EditorTabViewState,
    ): Generator<Promise<IApiTabData>, void, IApiTabData> {
      const apiTabData = yield this.architectApi.openDocumentationEditor(node.origamId);
      const editorData = new EditorData(apiTabData, node.parent);
      this.openEditor(editorData, 'DocumentationEditor');
    }.bind(this);
  }

  openDeploymentScriptsGeneratorModule() {
    return function* (
      this: EditorTabViewState,
    ): Generator<Promise<IDatabaseResultResponse>, void, IDatabaseResultResponse> {
      const response = yield this.architectApi.fetchDeploymentScriptsList(null);

      const tempTabData: IApiTabData = {
        tabId: DeploymentScriptsGeneratorModuleId,
        tabType: 'DeploymentScriptsGeneratorModule' as EditorType,
        parentNodeId: undefined,
        isDirty: false,
        node: {
          id: '',
          origamId: '',
          nodeText: '',
          editorType: 'DeploymentScriptsGeneratorModule',
        },
        data: {
          possibleDeploymentVersions: response.deploymentVersions,
          currentDeploymentVersionId: response.currentDeploymentVersionId,
          results: response.results,
        },
      };

      const editorData = new EditorData(tempTabData, null);
      this.openEditor(editorData, 'DeploymentScriptsGeneratorModule');
      this.rootStore.uiState.setDsGeneratorState({ isOpen: true });
    }.bind(this);
  }

  openAiSettingsModule() {
    return function* (
      this: EditorTabViewState,
    ): Generator<Promise<[string, AgentConnection]>, void, [string, AgentConnection]> {
      const existing = this.editorsContainers.find(
        editor => editor.state.tabId === AiSettingsModuleId,
      );
      if (existing) {
        this.setActiveEditor(AiSettingsModuleId);
        return;
      }

      void this.rootStore.aiToolSectionsState.load();

      const [customInstructions, connection] = yield Promise.all([
        getCustomInstructions(),
        getAgentConnection(),
      ]);

      const tempTabData: IApiTabData = {
        tabId: AiSettingsModuleId,
        tabType: 'AiSettingsModule',
        parentNodeId: undefined,
        isDirty: false,
        node: {
          id: '',
          origamId: '',
          nodeText: '',
          editorType: null,
        },
        data: {
          customInstructions,
          model: connection.model,
          router: connection.router,
          hasApiKey: connection.hasApiKey,
        },
      };

      const editorData = new EditorData(tempTabData, null);
      this.openEditor(editorData, 'AiSettingsModule');
    }.bind(this);
  }

  openShowSqlEditor(dataStructureId: string, dataStructureName: string, sql: string) {
    const tabId = ShowSqlEditorIdPrefix + dataStructureId;
    const existing = this.editorsContainers.find(editor => editor.state.tabId === tabId);
    if (existing) {
      this.setActiveEditor(tabId);
      return;
    }

    const tempTabData: IApiTabData = {
      tabId,
      tabType: 'ShowSqlEditor',
      parentNodeId: undefined,
      isDirty: false,
      node: {
        id: '',
        origamId: '',
        nodeText: '',
        editorType: null,
      },
      data: {
        dataStructureId,
        dataStructureName,
        sql,
      },
    };

    const editorData = new EditorData(tempTabData, null);
    this.openEditor(editorData);
  }

  openSearchResults(queryText: string, results: ISearchResult[], label: string) {
    const existingEditor = this.editorsContainers.find(
      editor => editor.state instanceof SearchResultsTabState,
    );
    if (existingEditor) {
      const editorState = existingEditor.state as SearchResultsTabState;
      editorState.query = queryText;
      editorState.results = results;
      editorState.label = label;
      this.setActiveEditor(editorState.tabId);
      return;
    }

    const tempTabData: IApiTabData = {
      tabId: SearchEditorId,
      tabType: 'SearchResultsEditor',
      parentNodeId: undefined,
      isDirty: false,
      node: {
        id: '',
        origamId: '',
        nodeText: '',
        editorType: null,
      },
      data: {
        query: queryText,
        results,
      },
    };

    const editorData = new EditorData(tempTabData, null);
    this.openEditor(editorData);
  }

  openModelCheckResults(result: IModelCheckResult) {
    const existingEditor = this.editorsContainers.find(
      editor => editor.state instanceof ModelCheckResultsTabState,
    );
    if (existingEditor) {
      const editorState = existingEditor.state as ModelCheckResultsTabState;
      editorState.result = result;
      this.setActiveEditor(editorState.tabId);
      return;
    }

    const tempTabData: IApiTabData = {
      tabId: ModelCheckEditorId,
      tabType: 'ModelCheckResultsEditor',
      parentNodeId: undefined,
      isDirty: false,
      node: {
        id: '',
        origamId: '',
        nodeText: '',
        editorType: null,
      },
      data: {
        result,
      },
    };

    const editorData = new EditorData(tempTabData, null);
    this.openEditor(editorData);
    this.rootStore.uiState.setModelCheckOpen(true);
  }

  openEditor(editorData: EditorData, editorType?: EditorType) {
    const alreadyOpenEditor = this.editorsContainers.find(
      editor => editor.state.tabId === editorData.editorId,
    );
    if (alreadyOpenEditor) {
      this.setActiveEditor(alreadyOpenEditor.state.tabId);
      return;
    }

    const editor = getEditorContainer({
      editorType: editorType === undefined ? editorData.editorType : editorType,
      editorData: editorData,
      architectApi: this.architectApi,
      modelTreeState: this.rootStore.modelTreeState,
      uiState: this.rootStore.uiState,
      aiToolSectionsState: this.rootStore.aiToolSectionsState,
      runGeneratorHandled: this.runGeneratorHandled,
    });
    if (!editor) {
      return;
    }

    this.editorsContainers.push(editor);
    this.setActiveEditor(editor.state.tabId);
  }

  get activeEditorState() {
    return this.editorsContainers.find(editor => editor.state.isActive)?.state;
  }

  setActiveEditor(schemaItemId: string) {
    for (const editor of this.editorsContainers) {
      editor.state.isActive = editor.state.tabId === schemaItemId;
    }
  }

  closeAllEditors() {
    return function* (this: EditorTabViewState): Generator<Promise<any>, boolean, any> {
      const dirtyEditors = this.editorsContainers.filter(editor => editor.state.isDirty);
      if (dirtyEditors.length > 0) {
        const saveChanges = yield askYesNoQuestion(
          this.rootStore.dialogStack,
          'Save changes',
          dirtyEditors.length === 1
            ? `Do you want to save ${dirtyEditors[0].state.label}?`
            : `Do you want to save changes to ${dirtyEditors.length} open tabs?`,
        );
        switch (saveChanges) {
          case YesNoResult.Cancel:
            return false;
          case YesNoResult.Yes:
            for (const editor of dirtyEditors) {
              yield* editor.state.save();
            }
            break;
          case YesNoResult.No:
            break;
        }
      }

      for (const editor of this.editorsContainers) {
        yield editor.state.pendingChanges?.discard() ?? Promise.resolve();
        editor.state.dispose?.();
      }
      this.editorsContainers = [];
      yield this.architectApi.closeAllTabs();
      this.rootStore.uiState.setDsGeneratorState({ isOpen: false });
      this.rootStore.uiState.setModelCheckOpen(false);
      return true;
    }.bind(this);
  }

  closeEditor(editorId: string) {
    return function* (this: EditorTabViewState): Generator<Promise<any>, void, any> {
      const closingEditor = this.editorsContainers.find(
        (editor: EditorContainer) => editor.state.tabId === editorId,
      );
      if (closingEditor?.state.isDirty) {
        const saveChanges = yield askYesNoQuestion(
          this.rootStore.dialogStack,
          T('Save changes', 'editor_close_save_changes_title'),
          T(
            'Do you want to save {0}?',
            'editor_close_save_changes_question',
            closingEditor.state.label,
          ),
        );
        switch (saveChanges) {
          case YesNoResult.No:
            break;
          case YesNoResult.Cancel:
            return;
          case YesNoResult.Yes:
            yield* closingEditor.state.save();
            break;
        }
      }

      yield closingEditor?.state.pendingChanges?.discard() ?? Promise.resolve();
      closingEditor?.state.dispose?.();

      this.editorsContainers = this.editorsContainers.filter(
        (editor: EditorContainer) => editor.state.tabId !== editorId,
      );

      if (editorId === DeploymentScriptsGeneratorModuleId) {
        this.rootStore.uiState.setDsGeneratorState({ isOpen: false });
      } else if (editorId === ModelCheckEditorId) {
        this.rootStore.uiState.setModelCheckOpen(false);
      } else if (
        editorId !== SearchEditorId &&
        editorId !== AiSettingsModuleId &&
        !editorId.startsWith(ShowSqlEditorIdPrefix)
      ) {
        yield this.architectApi.closeTab(editorId);
      }

      if (this.editorsContainers.length > 0) {
        const editorToActivate = this.editorsContainers[this.editorsContainers.length - 1];
        this.setActiveEditor(editorToActivate.state.tabId);
      }
    }.bind(this);
  }

  // Force-closes tabs of the given schema items (e.g. after they were deleted). No save prompt. Items no longer exist.
  closeEditorsByOrigamIds(origamIds: string[]) {
    return function* (this: EditorTabViewState): Generator<Promise<any>, void, any> {
      if (origamIds.length === 0) {
        return;
      }
      const idSet = new Set(origamIds);
      const editorsToClose = this.editorsContainers.filter(editor => {
        const schemaItemId = editor.state.tabId.split('_')[1];
        return schemaItemId !== undefined && idSet.has(schemaItemId);
      });
      if (editorsToClose.length === 0) {
        return;
      }

      const closedTabIds = new Set(editorsToClose.map(editor => editor.state.tabId));
      for (const editor of editorsToClose) {
        yield editor.state.pendingChanges?.discard() ?? Promise.resolve();
        editor.state.dispose?.();
      }
      this.editorsContainers = this.editorsContainers.filter(
        editor => !closedTabIds.has(editor.state.tabId),
      );

      for (const tabId of closedTabIds) {
        yield this.architectApi.closeTab(tabId);
      }

      if (this.editorsContainers.length > 0 && !this.activeEditorState) {
        const editorToActivate = this.editorsContainers[this.editorsContainers.length - 1];
        this.setActiveEditor(editorToActivate.state.tabId);
      }
    }.bind(this);
  }
}

export interface IEditorNode extends IApiEditorNode {
  parent: TreeNode | null;
}
