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

export interface IArchitectApi {
  getOpenTabs(): Promise<IApiTabData[]>;

  getModelVersionStatus(): Promise<IModelVersionStatus>;

  getPackages(): Promise<IPackagesInfo>;

  setActivePackage(packageId: string): Promise<void>;

  checkPackageVersion(packageId: string): Promise<IPackageVersionInfo[]>;

  updatePackageDatabase(packageId: string): Promise<void>;

  createPackage(name: string): Promise<IPackage>;

  deletePackage(packageId: string): Promise<void>;

  getPackageReferences(): Promise<IPackageReferencesInfo>;

  updatePackageReferences(packageId: string, referencedPackageIds: string[]): Promise<void>;

  getTopModelNodes(): Promise<IApiTreeNode[]>;

  getNodeChildren(node: INodeLoadData): Promise<IApiTreeNode[]>;

  getMoveVerdicts(args: {
    source: INodeLoadData;
    targets: INodeLoadData[];
  }): Promise<IMoveVerdict[]>;

  getMoveTargets(args: { source: INodeLoadData; packageId?: string }): Promise<IMoveTargetsResult>;

  moveNode(args: {
    source: INodeLoadData;
    target: INodeLoadData;
    isCopy: boolean;
    packageId?: string;
  }): Promise<IMoveNodeResult>;

  searchSchemaByAllFields(query: string): Promise<ISearchResult[]>;

  searchReferences(schemaItemId: string): Promise<ISearchResult[]>;

  searchDependencies(schemaItemId: string): Promise<ISearchResult[]>;

  locateSchemaItem(schemaItemId: string): Promise<ISearchResult>;

  runModelCheck(): Promise<IModelCheckResult>;

  getModelCheckResult(): Promise<IModelCheckResult>;

  rebuildLocalizationFiles(): Promise<string[]>;

  openTab(schemaItemId: string): Promise<IApiTabData>;

  closeTab(tabId: string): Promise<void>;

  closeAllTabs(): Promise<void>;

  persistChanges(schemaItemId: string): Promise<void>;

  persistSectionEditorChanges(schemaItemId: string): Promise<void>;

  updateProperties(
    schemaItemId: string | undefined,
    changes: IPropertyChange[],
  ): Promise<IUpdatePropertiesResult>;

  getDropDownValues(request: IDropDownRequest): Promise<IDropDownOptions>;

  getCollection(schemaItemId: string, propertyName: string): Promise<ICollectionData>;

  addCollectionMember(
    schemaItemId: string,
    propertyName: string,
    newMember: string,
  ): Promise<ICollectionData>;

  removeCollectionMember(
    schemaItemId: string,
    propertyName: string,
    memberId: string,
  ): Promise<ICollectionData>;

  updateCollectionMember(
    schemaItemId: string,
    propertyName: string,
    memberId: string,
    changes: IPropertyChange[],
  ): Promise<ICollectionData>;

  deleteSchemaItem(schemaItemId: string): Promise<void>;

  getMenuItems(node: INodeLoadData): Promise<IMenuItemInfo[]>;

  createNode(node: INodeLoadData, typeName: string, name?: string | null): Promise<IApiTabData>;

  createGroup(node: INodeLoadData, name: string): Promise<IApiTreeNode>;

  renameGroup(node: INodeLoadData, name: string): Promise<IApiTreeNode>;

  deleteGroup(nodeId: string): Promise<IDeleteGroupResult>;

  updateSectionEditor(args: {
    schemaItemId: string | undefined;
    name: string;
    selectedDataSourceId: string;
    modelChanges: IModelChange[];
  }): Promise<ISectionEditorModel>;

  createSectionEditorItem(args: {
    editorSchemaItemId: string;
    parentControlSetItemId: string;
    componentType: string;
    fieldName?: string;
    top: number;
    left: number;
  }): Promise<IApiControl>;

  deleteSectionEditorItem(args: {
    schemaItemIds: string[];
    editorSchemaItemId: string;
  }): Promise<ISectionEditorModel>;

  updateScreenEditor(args: {
    schemaItemId: string | undefined;
    name: string;
    selectedDataSourceId: string;
    modelChanges: IModelChange[];
  }): Promise<IScreenEditorModel>;

  createScreenEditorItem(args: {
    editorSchemaItemId: string;
    parentControlSetItemId: string;
    controlItemId: string;
    top: number;
    left: number;
  }): Promise<IScreenEditorItem>;

  deleteScreenEditorItem(args: {
    schemaItemIds: string[];
    editorSchemaItemId: string;
  }): Promise<IScreenEditorModel>;

  loadSections(
    editorSchemaItemId: string,
    sectionIds: string[],
  ): Promise<Record<string, IApiControl>>;

  openDocumentationEditor(origamId: string): Promise<IApiTabData>;

  updateDocumentationProperties(
    schemaItemId: string,
    changes: IPropertyChange[],
  ): Promise<IUpdatePropertiesResult>;

  persistDocumentationChanges(schemaItemId: string): Promise<void>;

  validateTransformation(input: ITransformationInput): Promise<IValidationResult>;

  runTransformation(input: ITransformationInput): Promise<ITransformResult>;

  getXsltParameters(schemaItemId: string): Promise<IParametersResult>;

  setVersionCurrent(schemaItemId: string): Promise<void>;

  runUpdateScriptActivity(schemaItemId: string): Promise<IRunUpdateScriptActivityResult>;
  fetchDeploymentScriptsList(platform: string | null): Promise<IDatabaseResultResponse>;
  addToDeployment(request: IAddToDeploymentRequest): Promise<void>;
  addToModel(request: IAddToModelRequest): Promise<void>;

  getLookupWizardEntityData(entityId: string): Promise<ILookupWizardEntityData>;
  createLookup(request: ICreateLookupRequest): Promise<ICreateWizardResult>;

  createFilter(request: ICreateFilterRequest): Promise<ICreateWizardResult>;

  getScreenWizardData(entityId: string): Promise<IScreenWizardData>;
  createScreen(request: ICreateScreenRequest): Promise<ICreateWizardResult>;

  createWorkQueueClass(request: ICreateWorkQueueRequest): Promise<ICreateWizardResult>;

  getDataStructureWizardData(entityId: string): Promise<IDataStructureWizardData>;
  createDataStructure(request: ICreateDataStructureRequest): Promise<ICreateWizardResult>;

  getScreenFromSectionWizardData(screenSectionId: string): Promise<IScreenFromSectionWizardData>;
  createScreenFromSection(request: ICreateScreenFromSectionRequest): Promise<ICreateWizardResult>;

  createMenuItem(request: ICreateMenuItemRequest): Promise<ICreateWizardResult>;

  createWorkflowMenuItem(request: ICreateWorkflowMenuItemRequest): Promise<ICreateWizardResult>;

  createDataConstantMenuItem(
    request: ICreateDataConstantMenuItemRequest,
  ): Promise<ICreateWizardResult>;

  createRole(request: ICreateRoleRequest): Promise<ICreateWizardResult>;

  getLocalizationChildEntityWizardData(
    entityId: string,
  ): Promise<ILocalizationChildEntityWizardData>;
  createLocalizationChildEntity(
    request: ICreateLocalizationChildEntityRequest,
  ): Promise<ICreateWizardResult>;

  getScreenSectionWizardData(entityId: string): Promise<IScreenSectionWizardData>;
  createScreenSection(request: ICreateScreenSectionRequest): Promise<ICreateWizardResult>;

  getDataStructureSql(dataStructureId: string): Promise<IGetDataStructureSqlResult>;
  getDataStructureFilterSetSql(filterSetId: string): Promise<IGetDataStructureFilterSetSqlResult>;
}

export interface IGetDataStructureSqlResult {
  dataStructureId: string;
  dataStructureName: string;
  sql: string;
}

export interface IGetDataStructureFilterSetSqlResult {
  filterSetId: string;
  filterSetName: string;
  dataStructureName: string;
  sql: string;
}

export interface IRunUpdateScriptActivityResult {
  output: string;
}

export interface IShowSqlEditorData {
  dataStructureId: string;
  dataStructureName: string;
  sql: string;
}

export interface ICreateWorkQueueRequest {
  entityId: string;
  selectedFieldIds: string[];
}

export interface ICreateWizardResult {
  searchResults: ISearchResult[];
}

export interface ICreateMenuItemRequest {
  formId: string;
  caption: string;
  role: string;
}

export interface ICreateWorkflowMenuItemRequest {
  workflowId: string;
  caption: string;
  role: string;
}

export interface ICreateDataConstantMenuItemRequest {
  dataConstantId: string;
  caption: string;
  role: string;
}

export interface ICreateRoleRequest {
  itemId: string;
}

export interface ILocalizationEntityColumn {
  id: string;
  name: string;
}

export interface ILocalizationChildEntityWizardData {
  entityName: string;
  translationEntityName: string;
  columns: ILocalizationEntityColumn[];
}

export interface ICreateLocalizationChildEntityRequest {
  entityId: string;
  selectedFieldIds: string[];
}

export interface IScreenSectionWizardData {
  entityName: string;
  entityCaption: string;
  columns: IScreenWizardColumn[];
  existingScreenSectionNames: string[];
}

export interface ICreateScreenSectionRequest {
  entityId: string;
  name: string;
  caption: string;
  selectedFieldIds: string[];
}

export type CreateFilterType = 'Equal' | 'EqualParam' | 'Like' | 'LikeParam' | 'InList' | 'Between';

export interface ICreateFilterRequest {
  columnId: string;
  filterType: CreateFilterType;
}

export interface IScreenWizardData {
  entityName: string;
  columns: IScreenWizardColumn[];
  existingDataStructureNames: string[];
}

export interface IScreenWizardColumn {
  id: string;
  name: string;
  isPrimaryKey: boolean;
  canGenerateControl: boolean;
}

export interface ICreateScreenRequest {
  entityId: string;
  name: string;
  caption: string;
  selectedFieldIds: string[];
}

export interface ILookupIdName {
  id: string;
  name: string;
}

export interface ILookupWizardEntityData {
  entityName: string;
  primaryKeyId: string;
  primaryKeyName: string;
  defaultDisplayFieldId: string;
  columns: ILookupIdName[];
  filters: ILookupIdName[];
}

export interface ICreateLookupRequest {
  entityId: string;
  name: string;
  displayFieldId: string;
  idFilterId: string;
  listFilterId: string | null;
}

export interface IDataStructureWizardData {
  entityName: string;
  existingDataStructureNames: string[];
}

export interface ICreateDataStructureRequest {
  entityId: string;
  name: string;
}

export interface IScreenFromSectionWizardData {
  sectionName: string;
  existingDataStructureNames: string[];
}

export interface ICreateScreenFromSectionRequest {
  screenSectionId: string;
  name: string;
}

export interface ITransformationInput {
  schemaItemId: string;
  sourceDataStructureId: string | undefined;
  targetDataStructureId: string | undefined;
  ruleSetId: string | undefined;
  inputXml?: string;
  parameters?: IParameterData[];
}

export interface ShemaItemInfo {
  name: string;
  schemaItemId: string;
}

export interface IParametersResult {
  output: string;
  parameters: IParameterData[] | null;
}

export interface IParameterData {
  name: string;
  type: OrigamDataType;
  value: string;
}

export interface ITransformResult {
  output: string;
  xml: string;
}

export interface IValidationResult {
  isValid: boolean;
  output: string;
}

export interface IDatabaseResultResponse {
  deploymentVersions: IDeploymentVersion[];
  currentDeploymentVersionId: string | null;
  results: IDatabaseResult[];
}

export interface ISearchResult {
  foundIn: string;
  rootType: string;
  type: string;
  folder: string;
  package: string;
  packageReference: boolean;
  schemaId: string;
  parentNodeIds: string[];
  isOrphaned: boolean;
}

export interface ISearchResultsEditorData {
  query: string;
  results: ISearchResult[];
}

export interface IModelRuleError {
  item: ISearchResult;
  message: string;
}

export interface IModelFileError {
  text: string;
  link: string;
}

export interface IModelFileErrorSection {
  caption: string;
  errors: IModelFileError[];
}

export interface IModelCheckResult {
  lastRunAt: string | null;
  ruleErrors: IModelRuleError[];
  fileErrorSections: IModelFileErrorSection[];
}

export interface IModelCheckResultsEditorData {
  result: IModelCheckResult;
}

export interface IAddToDeploymentRequest {
  platform: string;
  deploymentVersionId: string;
  schemaItemIds: string[];
}

export interface IAddToModelRequest {
  platform: string;
  schemaItemNames: string[];
}

export interface IDeploymentVersion {
  id: string;
  name: string;
}

export interface IDatabaseResult {
  resultType: 'MissingInDatabase' | 'MissingInSchema' | 'ExistingButDifferent';
  itemName: string;
  remark: string;
  script: string;
  script2: string;
  schemaItemId: string;
  schemaItemType: 'TableMappingItem';
  platformName: 'MsSql' | 'PgSql';
}

export interface IScreenEditorModel {
  data: IScreenEditorData;
  isDirty: boolean;
}

export interface IScreenEditorItem {
  screenItem: IApiControl;
  section: IApiControl;
}

export interface IModelChange {
  schemaItemId: string;
  parentSchemaItemId: string | undefined;
  changes: IPropertyChange[];
}

export interface IPropertyChange {
  name: string;
  controlPropertyId: string | null;
  value: string | null;
}

export interface ISectionEditorModel {
  data: ISectionEditorData;
  isDirty: boolean;
}

export interface IDesignerEditorData {
  dataSources: IDataSource[];
  name: string;
  schemaExtensionId: string;
  rootControl: IApiControl;
  selectedDataSourceId: string;
  warnings: string[];
}

export interface ISectionEditorData extends IDesignerEditorData {
  fields: IEditorField[];
}

export interface IScreenEditorData extends IDesignerEditorData {
  sections: IToolBoxItem[];
  widgets: IToolBoxItem[];
}

export interface IToolBoxItem {
  id: string;
  name: string;
}

export interface IApiControl {
  name: string;
  id: string;
  type: string;
  properties: IApiEditorProperty[];
  children: IApiControl[];
}

export interface IUpdatePropertiesResult {
  propertyUpdates: IPropertyUpdate[];
  isDirty: boolean;
}
export interface IDataSource {
  schemaItemId: string;
  name: string;
}

export interface IEditorField {
  type: OrigamDataType;
  name: string;
}

export enum OrigamDataType {
  Boolean = 'Boolean',
  Blob = 'Blob',
  Byte = 'Byte',
  Currency = 'Currency',
  Date = 'Date',
  Long = 'Long',
  Memo = 'Memo',
  Float = 'Float',
  Integer = 'Integer',
  String = 'String',
  UniqueIdentifier = 'UniqueIdentifier',
  Xml = 'Xml',
  Array = 'Array',
  Geography = 'Geography',
  Object = 'Object',
}

export interface IPropertyUpdate {
  propertyName: string;
  type: PropertyType;
  value: PropertyValue;
  readOnly: boolean;
  errors: string[];
  dropDownValues: IDropDownValue[];
  dropDownError: string | null;
}

export interface IMenuItemInfo {
  caption: string;
  typeName: string;
  iconName: string;
  iconIndex: number | null;
  name: string | null;
}

export type EditorSubType =
  | 'DeploymentScriptsGeneratorModule'
  | 'DeploymentScriptsEditor'
  | 'GridEditor'
  | 'XsltEditor'
  | 'ScreenSectionEditor'
  | 'ScreenEditor'
  | null;

export type EditorType =
  | EditorSubType
  | 'DocumentationEditor'
  | 'SearchResultsEditor'
  | 'ModelCheckResultsEditor'
  | 'ShowSqlEditor'
  | 'AiSettingsModule';

export interface INodeLoadData {
  id: string;
  nodeText: string;
  isNonPersistentItem: boolean;
}

export interface IApiTreeNode extends INodeLoadData {
  origamId: string;
  hasChildNodes: boolean;
  defaultEditor: EditorSubType;
  childrenIds: string[];
  children?: IApiTreeNode[];
  iconUrl?: string;
  itemType?: string;
  itemTypeName?: string;
  isCurrentVersion?: boolean;
  deploymentStatus?: DeploymentStatus;
  nodeLevelType?: NodeLevelType;
  isInActivePackage?: boolean;
  isFileDirty?: boolean;
  isFolder?: boolean;
  isMandatoryField?: boolean;
  role?: string;
  canDrag?: boolean;
}

export interface IDeleteGroupResult {
  deletedSchemaItemIds: string[];
}

export type NodeLevelType = 'Category' | 'Provider' | 'Item';

export interface IMoveVerdict {
  key: string;
  canMove: boolean;
  canCopy: boolean;
}

export interface IMoveNodeResult {
  node: IApiTreeNode;
  parentNodeIds: string[];
}

export interface IMoveTarget {
  id: string;
  nodeText: string;
  key: string;
  path: string;
  depth: number;
  packageName: string;
  isInActivePackage: boolean;
  isCurrentLocation: boolean;
  canMove: boolean;
  canCopy: boolean;
}

export interface IMovePackage {
  id: string;
  name: string;
  isActive: boolean;
}

export interface IMoveTargetsResult {
  targets: IMoveTarget[];
  packages: IMovePackage[];
  packageId: string | null;
  packageRefusal: string | null;
  isSourceInActivePackage: boolean;
}

export interface IModelVersionStatus {
  upgradedFileCount: number;
  isNewerThanArchitect: boolean;
  architectVersion: string;
  newerModelDetails: INewerModelDetails | null;
}

export interface INewerModelDetails {
  className: string;
  modelVersion: string;
  supportedVersion: string | null;
  filePath: string;
}

export interface IPackagesInfo {
  packages: IPackage[];
  activePackageId: string;
}

export interface IPackage {
  id: string;
  name: string;
  version: string;
}

export interface IPackageVersionInfo extends IPackage {
  databaseVersion: string;
}

export interface IPackageReferencesInfo {
  packageId: string;
  candidates: IPackageReferenceCandidate[];
}

export interface IPackageReferenceCandidate {
  id: string;
  name: string;
  isReferenced: boolean;
  createsCycle: boolean;
}

export type PropertyType =
  | 'boolean'
  | 'enum'
  | 'string'
  | 'integer'
  | 'float'
  | 'looukup'
  | 'untyped'
  | 'fieldBinding'
  | 'color'
  | 'collection';

export type PropertyValue = boolean | number | string | string[] | ICollectionMember[] | null;

export interface ICollectionMember {
  id: string;
  name: string;
  readOnlyReason: string | null;
  properties: IApiEditorProperty[];
}

export interface ICollectionData {
  value: PropertyValue;
  members: ICollectionMember[];
  newMembers: IDropDownValue[];
  unspecifiedMember: ICollectionMember | null;
  isDirty: boolean;
}

export interface IDeploymentScriptsGeneratorModuleData {
  possibleDeploymentVersions: IDeploymentVersion[];
  currentDeploymentVersionId: string | null;
  results: IDatabaseResult[];
}

export interface IAiSettingsModuleData {
  customInstructions: string;
  model: string;
  router: string;
  hasApiKey: boolean;
}

export type DeploymentStatus = 'Pending' | 'Done';

export interface DocumentationEditorData {
  label: string;
  properties: IApiEditorProperty[];
}

export interface IApiEditorProperty {
  name: string;
  controlPropertyId: string | null;
  type: PropertyType;
  value: PropertyValue;
  dropDownValues: IDropDownValue[];
  dropDownError: string | null;
  category: string | null;
  description: string;
  readOnly: boolean;
  errors: string[];
}

export type IDropDownRequest =
  | {
      source: 'Property';
      schemaItemId: string;
      propertyName: string;
      controlSetItemId?: string;
      collectionName?: string;
      memberId?: string;
    }
  | { source: 'DataStructures' }
  | { source: 'DataSources'; schemaItemId: string }
  | { source: 'RuleSets'; schemaItemId: string };

export interface IDropDownOptions {
  values: IDropDownValue[];
  error: string | null;
}

export interface IDropDownValue {
  name: string;
  value: any;
}

export interface IApiTabData {
  tabId: string;
  tabType: EditorType;
  parentNodeId: string | undefined;
  node: IApiEditorNode;
  data:
    | IApiEditorProperty[]
    | ISectionEditorData
    | IScreenEditorData
    | DocumentationEditorData
    | IDeploymentScriptsGeneratorModuleData
    | ISearchResultsEditorData
    | IModelCheckResultsEditorData
    | IShowSqlEditorData
    | IAiSettingsModuleData;
  isDirty: boolean;
}

export interface IApiEditorNode {
  id: string;
  origamId: string;
  nodeText: string;
  editorType: EditorSubType;
  itemTypeName?: string;
}
