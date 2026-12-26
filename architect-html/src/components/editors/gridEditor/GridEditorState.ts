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
  ICollectionMember,
  IPropertyChange,
  IUpdatePropertiesResult,
} from '@api/IArchitectApi';
import { IEditorNode } from '@components/editorTabView/EditorTabViewState';
import { ITabState, IValidationError } from '@/components/editorTabView/ITabState';
import { ModelTreeState } from '@components/modelTree/ModelTreeState';
import { EditorProperty, toChanges } from '@editors/gridEditor/EditorProperty';
import { IPropertyManager } from '@editors/propertyEditor/IPropertyManager';
import { EditorChanges } from '@components/editorTabView/EditorChanges';
import { computed, flow, observable, when } from 'mobx';

export const UnsentValueDelayMs = 300;

export class GridEditorState implements ITabState, IPropertyManager {
  readonly pendingChanges = new EditorChanges(() => flow(this.sendUnsentValue.bind(this))());
  private editRevision = 0;
  private propertyRevisions = new Map<EditorProperty, number>();
  private acknowledgedRevisions = new Map<EditorProperty, number>();
  @observable accessor properties: EditorProperty[];
  @observable accessor isSaving = false;
  @observable accessor isActive = false;
  @observable accessor _isDirty: boolean;
  @observable.ref private accessor unsentProperty: EditorProperty | undefined;
  @observable private accessor isSendingUnsentValue = false;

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
    const hasLocalChange = !!this.unsentProperty || this.isSendingUnsentValue;
    return this._isDirty || hasLocalChange || this.pendingChanges.isDirty;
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
      yield this.pendingChanges.flush();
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
    onUpdated?: () => void,
  ): Generator<Promise<any>, void, any> {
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
    const revision = ++this.editRevision;
    for (const changed of changedProperties) this.propertyRevisions.set(changed, revision);
    const changes = toChanges(changedProperties);
    yield this.pendingChanges.runUpdate(async () => {
      await flow(this.updateProperties.bind(this))(changes, revision);
      onUpdated?.();
    }, property);
  }

  private *updateProperties(
    changes: IPropertyChange[],
    revision: number,
  ): Generator<Promise<IUpdatePropertiesResult>, void, IUpdatePropertiesResult> {
    changes = changes.filter(change => {
      const property = this.properties.find(item => item.name === change.name);
      return !property || (this.propertyRevisions.get(property) ?? 0) <= revision;
    });
    if (changes.length === 0) return;
    const updateResult = (yield this.architectApi.updateProperties(
      this.editorNode.origamId,
      changes,
    )) as IUpdatePropertiesResult;
    for (const change of changes) {
      const property = this.properties.find(item => item.name === change.name);
      if (property) this.acknowledgedRevisions.set(property, revision);
    }
    for (const property of this.properties) {
      // The server would echo the older value and overwrite what was typed meanwhile.
      if (
        property === this.unsentProperty ||
        (this.propertyRevisions.get(property) ?? 0) > revision ||
        (this.propertyRevisions.get(property) ?? 0) >
          (this.acknowledgedRevisions.get(property) ?? 0)
      ) {
        continue;
      }
      const propertyUpdate = updateResult.propertyUpdates.find(
        update => property.name === update.propertyName,
      );
      property.update(propertyUpdate);
    }
    this._isDirty = updateResult.isDirty;
  }

  getDropDownRequest(property: EditorProperty) {
    return {
      source: 'Property' as const,
      schemaItemId: this.origamId!,
      propertyName: property.name,
    };
  }

  *loadCollectionMembers(
    property: EditorProperty,
  ): Generator<Promise<ICollectionMember[]>, ICollectionMember[], ICollectionMember[]> {
    return yield this.architectApi.getCollectionMembers(this.editorNode.origamId, property.name);
  }
}
