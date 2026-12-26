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
  IArchitectApi,
  IDropDownOptions,
  IParameterData,
  IParametersResult,
  ITransformResult,
  IValidationResult,
  OrigamDataType,
  ShemaItemInfo,
} from '@api/IArchitectApi.ts';
import { GridEditorState } from '@editors/gridEditor/GridEditorState.ts';
import { action, observable } from 'mobx';
import { ITabViewState } from '@components/tabView/ITabViewState.ts';
import { IEditorNode } from '@components/editorTabView/EditorTabViewState.ts';
import { ModelTreeState } from '@components/modelTree/ModelTreeState.ts';
import { EditorProperty } from '@editors/gridEditor/EditorProperty.ts';
import { ITabState } from '@/components/editorTabView/ITabState';
import { IPropertyManager } from '@editors/propertyEditor/IPropertyManager.tsx';

export class XsltEditorState implements ITabViewState, ITabState, IPropertyManager {
  @observable public accessor activeTabIndex = 0;
  @observable public accessor parameters: string[] | undefined;
  @observable public accessor selectedParameter: string | undefined;
  @observable public accessor xmlResult = '';
  @observable public accessor inputXml = '<ROOT>\n</ROOT>';
  @observable public accessor parameterValues = new Map<string, string>();
  @observable public accessor parameterTypes = new Map<string, OrigamDataType>();
  @observable.shallow public accessor datastructures: (ShemaItemInfo | undefined)[] = [];
  @observable.shallow public accessor ruleSets: (ShemaItemInfo | undefined)[] = [];
  @observable accessor dataStructuresError: string | null = null;
  @observable accessor ruleSetsError: string | null = null;
  private dataStructuresRequest = 0;
  private ruleSetsRequest = 0;
  @observable public accessor sourceDataStructureId: string | undefined;
  @observable public accessor ruleSetId: string | undefined;
  private readonly gridEditorState: GridEditorState;
  public readonly nameProperty: EditorProperty | undefined;
  public readonly idProperty: EditorProperty | undefined;

  // This editor can be used with multiple Origam SchemaItems. If the item is XslRule,
  // there will be a property named targetDataStructurePropertyName which contains the
  // target datastructure id and if the datastructure id changes, the property
  // has to be updated as well.
  // If the edited schema is something else (e.g. XslTransformation)
  // The targetDataStructurePropertyName property will not be present, and we have
  // to store the id value somewhere else - targetDataStructureId.
  public readonly targetDataStructurePropertyName = 'Structure';
  public readonly targetStructureProperty: EditorProperty | undefined;
  @observable public accessor targetDataStructureId: string | undefined;
  private readonly transformPropertyName: string;

  get origamId() {
    return this.editorNode.origamId;
  }

  private get transformProperty(): EditorProperty | undefined {
    return this.gridEditorState.properties.find(x => x.name === this.transformPropertyName);
  }

  get xsl(): string {
    const value = this.transformProperty?.value;
    return typeof value === 'string' ? value : '';
  }

  get isXslReadOnly(): boolean {
    return this.transformProperty?.readOnly ?? false;
  }

  constructor(
    public tabId: string,
    private editorNode: IEditorNode,
    properties: EditorProperty[] | undefined,
    isDirty: boolean,
    private architectApi: IArchitectApi,
    modelTreeState: ModelTreeState,
  ) {
    this.gridEditorState = new GridEditorState(
      tabId,
      editorNode,
      properties,
      isDirty,
      architectApi,
      modelTreeState,
    );
    this.nameProperty = properties?.find(prop => prop.name === 'Name');
    this.idProperty = properties?.find(prop => prop.name === 'Id');
    this.targetStructureProperty = properties?.find(prop => prop.name === 'Structure');
    if (this.targetStructureProperty) {
      const { value, readOnly } = this.targetStructureProperty;
      this.targetDataStructureId = typeof value === 'string' && !readOnly ? value : undefined;
    }

    if (properties?.find(x => x.name === 'TextStore')) {
      this.transformPropertyName = 'TextStore';
    } else {
      this.transformPropertyName = 'Xsl';
    }
  }

  *onPropertyUpdated(property: EditorProperty, value: any): Generator<Promise<any>, void, any> {
    yield* this.gridEditorState.onPropertyUpdated(property, value, () => {
      if (this.targetStructureProperty && property.name === this.targetDataStructurePropertyName) {
        const target = this.targetStructureProperty.value;
        this.setTargetStructure(typeof target === 'string' ? target : undefined);
      }
    });
  }

  *save(): Generator<Promise<any>, void, any> {
    yield* this.gridEditorState.save();
  }

  getDropDownRequest(property: EditorProperty) {
    return this.gridEditorState.getDropDownRequest(property);
  }

  get pendingChanges() {
    return this.gridEditorState.pendingChanges;
  }

  get isDirty() {
    return this.gridEditorState.isDirty;
  }

  get validationErrors() {
    return this.gridEditorState.validationErrors;
  }

  get isActive() {
    return this.gridEditorState.isActive;
  }
  set isActive(value: boolean) {
    this.gridEditorState.isActive = value;
  }
  get label() {
    return this.gridEditorState.label;
  }

  *validate(): Generator<Promise<any>, IValidationResult, any> {
    yield this.pendingChanges.flush();
    return yield this.architectApi.validateTransformation({
      schemaItemId: this.editorNode.origamId,
      sourceDataStructureId: this.sourceDataStructureId ? this.sourceDataStructureId : undefined,
      targetDataStructureId: this.targetDataStructureId ? this.targetDataStructureId : undefined,
      ruleSetId: this.ruleSetId,
      parameters: this.parameterData,
    });
  }
  *transform(): Generator<Promise<any>, ITransformResult, any> {
    yield this.pendingChanges.flush();
    return yield this.architectApi.runTransformation({
      schemaItemId: this.editorNode.origamId,
      sourceDataStructureId: this.sourceDataStructureId ? this.sourceDataStructureId : undefined,
      targetDataStructureId: this.targetDataStructureId ? this.targetDataStructureId : undefined,
      ruleSetId: this.ruleSetId,
      inputXml: this.inputXml,
      parameters: this.parameterData,
    });
  }

  private get parameterData(): IParameterData[] {
    return (this.parameters ?? []).map(name => {
      return {
        name,
        type: this.parameterTypes.get(name) ?? OrigamDataType.String,
        value: this.parameterValues.get(name) ?? '',
      };
    });
  }
  *getXsltParameters(): Generator<Promise<any>, IParametersResult, any> {
    yield this.pendingChanges.flush();
    return yield this.architectApi.getXsltParameters(this.editorNode.origamId);
  }

  @action
  setParameters(parameters: IParameterData[] | null) {
    for (const parameter of parameters ?? []) {
      if (!this.parameters?.includes(parameter.name)) {
        this.parameterTypes.set(parameter.name, parameter.type);
      }
    }
    this.parameters = parameters?.map(x => x.name);
    if (!this.selectedParameter || !this.parameters?.includes(this.selectedParameter)) {
      this.selectedParameter = this.parameters?.[0];
    }
  }

  @action
  selectParameter(name: string) {
    this.selectedParameter = name;
  }

  @action
  setParameterType(name: string, type: OrigamDataType) {
    this.parameterTypes.set(name, type);
  }

  @action
  setParameterValue(name: string, value: string) {
    this.parameterValues.set(name, value);
  }

  @action
  setTargetStructure(value: string | undefined) {
    const target = value || undefined;
    if (target === this.targetDataStructureId) return;
    this.targetDataStructureId = target;
    this.ruleSetId = undefined;
    this.ruleSets = [];
    this.ruleSetsError = null;
    this.ruleSetsRequest++;
  }

  *loadSettings(): Generator<
    Promise<IDropDownOptions>,
    IDropDownOptions | undefined,
    IDropDownOptions
  > {
    const requestId = ++this.dataStructuresRequest;
    const options = yield this.architectApi.getDropDownValues({ source: 'DataStructures' });
    if (requestId !== this.dataStructuresRequest) return;
    this.dataStructuresError = options.error;
    this.datastructures = options.values.map(option =>
      option.value ? { name: option.name, schemaItemId: String(option.value) } : undefined,
    );
    return options;
  }

  *updateRuleSets(): Generator<
    Promise<IDropDownOptions>,
    IDropDownOptions | undefined,
    IDropDownOptions
  > {
    const requestId = ++this.ruleSetsRequest;
    const targetId = this.targetDataStructureId;
    if (!targetId) {
      this.ruleSets = [];
      this.ruleSetsError = null;
      return;
    }
    const options = yield this.architectApi.getDropDownValues({
      source: 'RuleSets',
      schemaItemId: targetId,
    });
    if (requestId !== this.ruleSetsRequest || targetId !== this.targetDataStructureId) return;
    this.ruleSetsError = options.error;
    this.ruleSets = options.values.map(option =>
      option.value ? { name: option.name, schemaItemId: String(option.value) } : undefined,
    );
    return options;
  }

  onTransformChange(value: string | undefined) {
    const textProperty = this.gridEditorState.properties.find(
      x => x.name === this.transformPropertyName,
    )!;
    this.gridEditorState.setUnsentValue(textProperty, value ?? '');
  }

  *sendUnsentValue(): Generator<Promise<any>, void, any> {
    yield* this.gridEditorState.sendUnsentValue();
  }
}
