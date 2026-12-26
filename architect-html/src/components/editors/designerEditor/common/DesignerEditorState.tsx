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

import { IArchitectApi, IDesignerEditorData } from '@api/IArchitectApi';
import { IEditorNode } from '@components/editorTabView/EditorTabViewState';
import { ModelTreeState } from '@components/modelTree/ModelTreeState';
import { Component } from '@editors/designerEditor/common/designerComponents/Component';
import { DesignSurfaceState } from '@editors/designerEditor/common/DesignSurfaceState';
import { IDesignerEditorState } from '@editors/designerEditor/common/IDesignerEditorState';
import { ToolboxState } from '@editors/designerEditor/common/ToolboxState';
import { EditorProperty } from '@editors/gridEditor/EditorProperty';
import { FlowHandlerInput } from '@errors/runInFlowWithHandler';
import { EditorChanges } from '@components/editorTabView/EditorChanges';
import { flow, observable } from 'mobx';
import { CancellablePromise } from 'mobx/dist/api/flow';
import { ReactElement } from 'react';

export abstract class DesignerEditorState implements IDesignerEditorState {
  public surface: DesignSurfaceState;
  public toolbox: ToolboxState;

  @observable accessor isActive: boolean = false;
  readonly pendingChanges = new EditorChanges();
  @observable private accessor storedDirty = false;

  get isDirty() {
    return this.storedDirty || this.pendingChanges.isDirty;
  }
  set isDirty(value: boolean) {
    this.storedDirty = value;
  }
  @observable.shallow accessor warnings: string[] = [];

  get origamId() {
    return this.editorNode.origamId;
  }

  get label() {
    return this.toolbox.name;
  }

  get componentProvider() {
    return this.surface;
  }

  protected constructor(
    public tabId: string,
    protected editorNode: IEditorNode,
    isDirty: boolean,
    editorData: IDesignerEditorData,
    toolbox: ToolboxState,
    protected architectApi: IArchitectApi,
    private modelTreeState: ModelTreeState,
    runGeneratorHandled: (args: FlowHandlerInput) => CancellablePromise<any>,
    loadComponent?: (componentId: string, properties: EditorProperty[]) => Promise<ReactElement>,
  ) {
    this.isDirty = isDirty;
    this.warnings = editorData.warnings ?? [];
    this.toolbox = toolbox;
    this.surface = new DesignSurfaceState(
      editorData,
      this.update.bind(this),
      runGeneratorHandled,
      loadComponent,
    );
    this.surface.pendingChanges = this.pendingChanges;
    this.surface.origamId = this.origamId!;
    toolbox.pendingChanges = this.pendingChanges;
    toolbox.onNameTopPropertiesChanged = warnings => {
      this.isDirty = true;
      this.warnings = warnings;
    };
  }

  public abstract delete(components: Component[]): void;

  public abstract create(x: number, y: number): void;

  protected abstract updateModel(): Generator<Promise<any>, void, any>;

  protected *update(): Generator<Promise<any>, void, any> {
    yield this.pendingChanges.runUpdate(
      () =>
        flow(
          function* (this: DesignerEditorState) {
            const revision = this.surface.beginUpdate();
            yield* this.updateModel();
            this.surface.completeUpdate(revision);
          }.bind(this),
        )(),
      this,
    );
  }

  *save(): Generator<Promise<any>, void, any> {
    yield* this.modelTreeState.reloadParentOf(this.editorNode.origamId, this.editorNode.parent);
    this.isDirty = false;
  }
}
