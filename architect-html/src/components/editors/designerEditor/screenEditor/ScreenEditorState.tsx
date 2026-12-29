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

import { T } from '@/main';
import { IArchitectApi, IScreenEditorData } from '@api/IArchitectApi';
import { IEditorNode } from '@components/editorTabView/EditorTabViewState';
import { ModelTreeState } from '@components/modelTree/ModelTreeState';
import { Component } from '@editors/designerEditor/common/designerComponents/Component';
import {
  controlToComponent,
  toComponentRecursive,
} from '@editors/designerEditor/common/designerComponents/ControlToComponent';
import { TabControl, TabPage } from '@editors/designerEditor/common/designerComponents/TabControl';
import { DesignerEditorState } from '@editors/designerEditor/common/DesignerEditorState';
import { IDesignerVerb } from '@editors/designerEditor/common/IComponentProvider';
import { SectionItem } from '@editors/designerEditor/common/SectionItem';
import { ScreenToolboxState } from '@editors/designerEditor/screenEditor/ScreenToolboxState';
import { EditorProperty, toChanges } from '@editors/gridEditor/EditorProperty';
import { FlowHandlerInput } from '@errors/runInFlowWithHandler';
import { when } from 'mobx';
import { CancellablePromise } from 'mobx/dist/api/flow';
import { ReactElement } from 'react';

export class ScreenEditorState extends DesignerEditorState {
  public screenToolbox: ScreenToolboxState;

  constructor(
    editorId: string,
    editorNode: IEditorNode,
    isDirty: boolean,
    screenEditorData: IScreenEditorData,
    screenToolboxState: ScreenToolboxState,
    architectApi: IArchitectApi,
    modelTreeState: ModelTreeState,
    runGeneratorHandled: (args: FlowHandlerInput) => CancellablePromise<any>,
  ) {
    super(
      editorId,
      editorNode,
      isDirty,
      screenEditorData,
      screenToolboxState.toolboxState,
      architectApi,
      modelTreeState,
      runGeneratorHandled,
      getSectionLoader(architectApi, editorNode.origamId),
    );
    this.screenToolbox = screenToolboxState;
    this.surface.getVerbs = component => this.getTabVerbs(component);
  }

  private getTabVerbs(component: Component): IDesignerVerb[] {
    const tabControl = component instanceof TabPage ? component.parent : component;
    if (!(tabControl instanceof TabControl)) {
      return [];
    }
    const activeTab = tabControl.activeTab;
    return [
      {
        id: 'add-tab',
        label: T('Add Tab', 'screen_editor_add_tab'),
        disabled: false,
        action: this.createTabPage(tabControl),
      },
      {
        id: 'remove-tab',
        label: T('Remove Tab', 'screen_editor_remove_tab'),
        disabled: !activeTab || tabControl.numberOfTabs === 1,
        action: function* (this: ScreenEditorState): Generator<Promise<any>, void, any> {
          yield* this.delete(activeTab!.getAllChildren())();
          this.surface.selectComponent(
            this.surface.components.find(candidate => candidate.id === tabControl.id),
          );
        }.bind(this),
      },
    ];
  }

  delete(components: Component[]) {
    return function* (this: ScreenEditorState): Generator<Promise<any>, void, any> {
      const newData = yield this.architectApi.deleteScreenEditorItem({
        editorSchemaItemId: this.toolbox.id,
        schemaItemIds: components.map(x => x.id),
      });
      yield* this.surface.loadComponents(newData.data.rootControl);
      this.warnings = newData.data.warnings ?? [];
      this.isDirty = true;
    }.bind(this);
  }

  createTabPage(tabControl: TabControl) {
    return function* (this: ScreenEditorState): Generator<Promise<any>, void, any> {
      const tabPageControlItemId = '6d13ec20-3b17-456e-ae43-3021cb067a70';
      const screenEditorItem = yield this.architectApi.createScreenEditorItem({
        editorSchemaItemId: this.editorNode.origamId,
        parentControlSetItemId: tabControl.id,
        controlItemId: tabPageControlItemId,
        top: 10,
        left: 10,
      });

      const sectionLoader = getSectionLoader(this.architectApi, this.editorNode.origamId);
      const newComponent = yield controlToComponent(
        screenEditorItem.screenItem,
        tabControl,
        this.surface.getChildren.bind(this.surface),
        sectionLoader,
      );
      newComponent.width = newComponent.width ?? 400;
      newComponent.height = newComponent.height ?? 20;
      this.surface.components.push(newComponent);
      this.surface.draggedComponentData = null;
      this.isDirty = true;
      tabControl.setVisible(newComponent.id);
      if (this.surface.selectedComponent?.parent === tabControl) {
        this.surface.selectComponent(newComponent);
      }

      const panelSizeChanged = this.surface.updatePanelSize(newComponent);
      if (panelSizeChanged) {
        yield* this.update() as any;
      }
    }.bind(this);
  }

  create(x: number, y: number) {
    return function* (this: ScreenEditorState): Generator<Promise<any>, void, any> {
      const parent = this.surface.findComponentAt(x, y);
      const relativeX = x - parent.absoluteLeft - parent.childOffsetLeft;
      const relativeY = y - parent.absoluteTop - parent.childOffsetTop;

      const screenEditorItem = yield this.architectApi.createScreenEditorItem({
        editorSchemaItemId: this.editorNode.origamId,
        parentControlSetItemId: parent.id,
        controlItemId: this.surface.draggedComponentData!.identifier!,
        top: Math.max(0, Math.round(relativeY)),
        left: Math.max(0, Math.round(relativeX)),
      });

      const sectionLoader = getSectionLoader(this.architectApi, this.editorNode.origamId);

      const components: Component[] = yield toComponentRecursive(
        screenEditorItem.screenItem,
        parent,
        [],
        this.surface.getChildren.bind(this.surface),
        sectionLoader,
      );
      for (const newComponent of components) {
        newComponent.width = newComponent.width ?? 400;
        newComponent.height = newComponent.height ?? 20;
        this.surface.components.push(newComponent);
      }
      const rootComponent = components[0];
      this.surface.draggedComponentData = null;
      this.isDirty = true;

      parent.onChildrenChanged();
      this.surface.updatePanelSize(rootComponent);
      yield* this.update() as any;
    }.bind(this);
  }

  *save(): Generator<Promise<any>, void, any> {
    yield when(() => !this.isLoadingDropDown);
    yield this.architectApi.persistChanges(this.editorNode.origamId);
    yield* super.save();
  }

  protected *update(): Generator<Promise<any>, void, any> {
    const modelChanges = this.surface.components.map(x => {
      return {
        schemaItemId: x.id,
        parentSchemaItemId: x.parent?.id,
        changes: toChanges(x.properties),
      };
    });
    const updateResult = yield this.architectApi.updateScreenEditor({
      schemaItemId: this.toolbox.id,
      name: this.toolbox.name,
      selectedDataSourceId: this.toolbox.selectedDataSourceId,
      modelChanges: modelChanges,
    });
    this.isDirty = updateResult.isDirty;
    const newData = updateResult.data;
    this.toolbox.name = newData.name;
    this.toolbox.selectedDataSourceId = newData.selectedDataSourceId;
    this.warnings = newData.warnings ?? [];
    this.surface.updateComponents(newData.rootControl);
    this.surface.restorePointerStates();
  }
}

function getSectionLoader(architectApi: IArchitectApi, editorNodeId: string) {
  return async function loadSection(
    sectionId: string,
    properties: EditorProperty[],
  ): Promise<ReactElement> {
    const sectionControls = await architectApi.loadSections(editorNodeId, [sectionId]);
    const sectionComponents = await toComponentRecursive(sectionControls[sectionId], null, []);
    const sectionRoot = sectionComponents.find(component => component.parent === null)!;
    const gridVisible = properties.find(property => property.name === 'GridVisible');
    if (gridVisible) {
      sectionRoot.properties = sectionRoot.properties.map(property =>
        property.name === 'GridVisible' ? gridVisible : property,
      );
    }
    return <SectionItem components={sectionComponents} />;
  };
}
