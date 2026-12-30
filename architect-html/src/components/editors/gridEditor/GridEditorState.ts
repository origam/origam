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
import {
  IArchitectApi,
  IDropDownOptions,
  IDropDownRequest,
  IUpdatePropertiesResult,
} from '@api/IArchitectApi';
import { IEditorNode } from '@components/editorTabView/EditorTabViewState';
import { ITabState, IValidationError } from '@/components/editorTabView/ITabState';
import { ModelTreeState } from '@components/modelTree/ModelTreeState';
import {
  EditorProperty,
  loadCurrentDropDownOptions,
  toChanges,
} from '@editors/gridEditor/EditorProperty';
import { CollectionEditorState } from '@editors/propertyEditor/CollectionEditorState';
import { IPropertyManager } from '@editors/propertyEditor/IPropertyManager';
import { computed, observable, when } from 'mobx';

export const UnsentValueDelayMs = 300;

export class GridEditorState implements ITabState, IPropertyManager {
  @observable accessor properties: EditorProperty[];
  @observable accessor isSaving = false;
  private propertyUpdates = new Set<Promise<IUpdatePropertiesResult>>();
  @observable accessor isActive = false;
  @observable accessor _isDirty: boolean;
  @observable.ref private accessor unsentProperty: EditorProperty | undefined;
  @observable private accessor isSendingUnsentValue = false;
  @observable private accessor collectionEditors = new Map<string, CollectionEditorState>();

  constructor(
    public tabId: string,
    protected editorNode: IEditorNode,
    properties: EditorProperty[] | undefined,
    isDirty: boolean,
    protected architectApi: IArchitectApi,
    protected modelTreeState: ModelTreeState,
  ) {
    this._isDirty = isDirty;
    this.properties = properties ?? [];
  }

  @computed
  get isDirty() {
    const hasLocalChange =
      !!this.unsentProperty ||
      this.isSendingUnsentValue ||
      [...this.collectionEditors.values()].some(editor => editor.hasPendingChanges);
    return this._isDirty || hasLocalChange;
  }

  @computed
  get validationErrors(): IValidationError[] {
    return this.properties
      .filter(p => p.error)
      .map(p => ({ propertyName: p.name, error: p.error! }));
  }

  get origamId() {
    return this.editorNode.origamId;
  }

  get label() {
    const nameValue = this.properties.find(x => x.name === 'Name')?.value;
    return typeof nameValue === 'string' ? nameValue : '';
  }

  get title(): string {
    const typeName = this.editorNode.itemTypeName;
    const label = this.label;
    if (typeName && label) {
      return T('{0}: {1}', 'grid_editor_title_full', typeName, label);
    }
    if (typeName) {
      return typeName;
    }
    return T('Editing: {0}', 'grid_editor_title', label);
  }

  *save(): Generator<Promise<any>, void, any> {
    try {
      this.isSaving = true;
      yield* this.sendUnsentValue();
      for (const collectionEditor of this.collectionEditors.values()) {
        yield* collectionEditor.confirmChanges();
      }
      if (this.validationErrors.length > 0) {
        throw new Error(T('Fix the errors to save', 'save_blocked_by_errors'));
      }
      yield this.architectApi.persistChanges(this.editorNode.origamId);
      const treeNode = this.editorNode.parent;
      const fallbackParent =
        treeNode?.origamId === this.editorNode.origamId ? treeNode.parent : treeNode;
      yield* this.modelTreeState.reloadParentOf(this.editorNode.origamId, fallbackParent);
      this._isDirty = false;
    } finally {
      this.isSaving = false;
    }
  }

  setUnsentValue(property: EditorProperty, value: string) {
    property.value = value;
    this.unsentProperty = property;
  }

  // One request at a time, so the server never applies an older value after a newer one.
  *sendUnsentValue(): Generator<Promise<any>, void, any> {
    for (;;) {
      if (this.isSendingUnsentValue) {
        yield when(() => !this.isSendingUnsentValue);
      } else if (this.unsentProperty) {
        const property = this.unsentProperty;
        this.unsentProperty = undefined;
        this.isSendingUnsentValue = true;
        try {
          yield* this.onPropertyUpdated(property, property.value);
        } catch (error) {
          this.unsentProperty ??= property;
          throw error;
        } finally {
          this.isSendingUnsentValue = false;
        }
      } else {
        return;
      }
    }
  }

  *onPropertyUpdated(
    property: EditorProperty,
    value: any,
  ): Generator<Promise<IUpdatePropertiesResult>, void, IUpdatePropertiesResult> {
    const changedProperties: EditorProperty[] = [property];
    if (property.name === 'Name') {
      const oldName = property.value;
      for (const mappedName of ['MappedObjectName', 'MappedColumnName']) {
        const mapped = this.properties.find(p => p.name === mappedName);
        if (
          mapped &&
          !mapped.readOnly &&
          (mapped.value === null ||
            mapped.value === undefined ||
            mapped.value === '' ||
            mapped.value === oldName)
        ) {
          mapped.value = value;
          changedProperties.push(mapped);
        }
      }
    }
    property.value = value;
    const changes = toChanges(changedProperties);
    const update = this.architectApi.updateProperties(this.editorNode.origamId, changes);
    this.propertyUpdates.add(update);
    let updateResult: IUpdatePropertiesResult;
    try {
      updateResult = yield update;
    } finally {
      this.propertyUpdates.delete(update);
    }
    for (const property of this.properties) {
      // The server would echo the older value and overwrite what was typed meanwhile.
      if (property === this.unsentProperty) {
        continue;
      }
      const propertyUpdate = updateResult.propertyUpdates.find(
        update => property.name === update.propertyName,
      );
      property.update(propertyUpdate);
    }
    this._isDirty = updateResult.isDirty;
  }

  createCollectionEditor(property: EditorProperty): CollectionEditorState {
    const collectionEditor = new CollectionEditorState(
      this.editorNode.origamId,
      property.name,
      this.architectApi,
      data => {
        this.collectionEditors.set(property.name, collectionEditor);
        property.value = data.value;
        this._isDirty = data.isDirty;
      },
    );
    return collectionEditor;
  }

  *loadDropDownOptions(
    getRequest: () => IDropDownRequest | undefined,
  ): Generator<Promise<any>, IDropDownOptions | undefined, any> {
    do {
      yield* this.sendUnsentValue();
      yield Promise.all(this.propertyUpdates);
    } while (this.unsentProperty || this.isSendingUnsentValue || this.propertyUpdates.size);
    const request = getRequest();
    if (!request) return;
    return yield* loadCurrentDropDownOptions(
      () => this.architectApi.getDropDownValues(request),
      () => [
        getRequest(),
        this.properties.map(property => [property.value, property.type, property.readOnly]),
      ],
    );
  }

  *loadDropDownValues(property: EditorProperty): Generator<Promise<any>, void, any> {
    const options = yield* this.loadDropDownOptions(() => {
      if (property.readOnly || !['enum', 'looukup', 'fieldBinding'].includes(property.type)) return;
      return { source: 'Property', schemaItemId: this.origamId, propertyName: property.name };
    });
    if (options) property.setDropDownOptions(options);
  }
}
