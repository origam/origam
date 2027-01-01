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
  IAddToDeploymentRequest,
  IAddToModelRequest,
  IApiControl,
  IApiTabData,
  IApiTreeNode,
  IArchitectApi,
  ICollectionData,
  ICreateLookupRequest,
  ICreateWizardResult,
  IDatabaseResultResponse,
  IDeleteGroupResult,
  ILookupWizardEntityData,
  IMenuItemInfo,
  IModelChange,
  IModelCheckResult,
  IMoveNodeResult,
  IMoveTargetsResult,
  IModelVersionStatus,
  IMoveVerdict,
  INodeLoadData,
  IPackage,
  IPackageReferencesInfo,
  IPackagesInfo,
  IPackageVersionInfo,
  IParametersResult,
  IPropertyChange,
  IDropDownOptions,
  IDropDownRequest,
  IRunUpdateScriptActivityResult,
  ISearchResult,
  IScreenEditorItem,
  IScreenEditorModel,
  ISectionEditorModel,
  ITransformationInput,
  ITransformResult,
  IUpdatePropertiesResult,
  IValidationResult,
} from '@api/IArchitectApi';
import { HttpClient } from '@api/httpClient';

export class ArchitectApi implements IArchitectApi {
  errorHandler: (error: any) => void;
  http: HttpClient;

  constructor(errorHandler?: (error: any) => void) {
    this.errorHandler = errorHandler ?? simpleErrorHandler;
    this.http = new HttpClient(error => this.errorHandler(error));
  }

  async setActivePackage(packageId: string): Promise<void> {
    await this.http.post('/Package/SetActive', { id: packageId });
  }

  async checkPackageVersion(packageId: string): Promise<IPackageVersionInfo[]> {
    return (await this.http.post('/Package/CheckVersion', { id: packageId })).data;
  }

  async updatePackageDatabase(packageId: string): Promise<void> {
    await this.http.post('/Package/UpdateDatabase', { id: packageId });
  }

  async getModelVersionStatus(): Promise<IModelVersionStatus> {
    return (await this.http.get('/ModelVersion/GetStatus')).data;
  }

  async getPackages(): Promise<IPackagesInfo> {
    return (await this.http.get('/Package/GetAll')).data;
  }

  async rebuildLocalizationFiles(): Promise<string[]> {
    return (await this.http.post('/Localization/Rebuild')).data;
  }

  async createPackage(name: string): Promise<IPackage> {
    return (await this.http.post('/Package/Create', { name })).data;
  }

  async deletePackage(packageId: string): Promise<void> {
    await this.http.post('/Package/Delete', { id: packageId });
  }

  async getPackageReferences(): Promise<IPackageReferencesInfo> {
    return (await this.http.get('/Package/References')).data;
  }

  async updatePackageReferences(packageId: string, referencedPackageIds: string[]): Promise<void> {
    await this.http.post('/Package/UpdateReferences', { packageId, referencedPackageIds });
  }

  async getTopModelNodes(): Promise<IApiTreeNode[]> {
    return (await this.http.get(`/Model/GetTopNodes`)).data;
  }

  async getNodeChildren(node: IApiTreeNode): Promise<IApiTreeNode[]> {
    return (
      await this.http.get(`/Model/GetChildren`, {
        params: {
          id: node.origamId,
          nodeText: node.nodeText,
          isNonPersistentItem: node.isNonPersistentItem,
        },
      })
    ).data;
  }

  async getMoveVerdicts(args: {
    source: INodeLoadData;
    targets: INodeLoadData[];
  }): Promise<IMoveVerdict[]> {
    return (await this.http.post('/Model/GetMoveVerdicts', args)).data;
  }

  async getMoveTargets(args: {
    source: INodeLoadData;
    packageId?: string;
  }): Promise<IMoveTargetsResult> {
    return (await this.http.post('/Model/GetMoveTargets', args)).data;
  }

  async moveNode(args: {
    source: INodeLoadData;
    target: INodeLoadData;
    isCopy: boolean;
    packageId?: string;
  }): Promise<IMoveNodeResult> {
    return (await this.http.post('/Model/MoveNode', args)).data;
  }

  async searchSchemaByAllFields(query: string): Promise<ISearchResult[]> {
    return (
      await this.http.get('/Search/SearchSchemaByAllFields', {
        params: {
          query,
        },
      })
    ).data;
  }

  async runModelCheck(): Promise<IModelCheckResult> {
    return (await this.http.post('/ModelCheck/Run')).data;
  }

  async getModelCheckResult(): Promise<IModelCheckResult> {
    return (await this.http.get('/ModelCheck/Result')).data;
  }

  async searchReferences(schemaItemId: string): Promise<ISearchResult[]> {
    return (
      await this.http.get('/Search/References', {
        params: {
          schemaItemId,
        },
      })
    ).data;
  }

  async searchDependencies(schemaItemId: string): Promise<ISearchResult[]> {
    return (
      await this.http.get('/Search/Dependencies', {
        params: {
          schemaItemId,
        },
      })
    ).data;
  }

  async locateSchemaItem(schemaItemId: string): Promise<ISearchResult> {
    return (
      await this.http.get('/Search/Locate', {
        params: {
          schemaItemId,
        },
      })
    ).data;
  }

  async openTab(schemaItemId: string): Promise<IApiTabData> {
    return (await this.http.post('/Tab/Open', { schemaItemId: schemaItemId })).data;
  }

  async closeTab(tabId: string) {
    await this.http.post('/Tab/Close', { tabId: tabId });
  }

  async closeAllTabs() {
    await this.http.post('/Tab/CloseAll', {});
  }

  async openDocumentationEditor(schemaItemId: string): Promise<IApiTabData> {
    return (await this.http.post('/Documentation/OpenEditor', { schemaItemId: schemaItemId })).data;
  }

  async updateDocumentationProperties(
    schemaItemId: string,
    changes: IPropertyChange[],
  ): Promise<IUpdatePropertiesResult> {
    return (
      await this.http.post(`/Documentation/Update`, {
        schemaItemId,
        changes,
      })
    ).data;
  }

  async persistDocumentationChanges(schemaItemId: string): Promise<void> {
    await this.http.post(`/Documentation/PersistChanges`, {
      schemaItemId,
    });
  }

  async validateTransformation(input: ITransformationInput): Promise<IValidationResult> {
    return (await this.http.post(`/Xslt/Validate`, input)).data;
  }

  async runTransformation(input: ITransformationInput): Promise<ITransformResult> {
    return (await this.http.post(`/Xslt/Transform`, input)).data;
  }

  async getXsltParameters(schemaItemId: string): Promise<IParametersResult> {
    return (await this.http.get(`/Xslt/Parameters`, { params: { schemaItemId } })).data;
  }

  async persistChanges(schemaItemId: string): Promise<void> {
    await this.http.post(`/Tab/PersistChanges`, {
      schemaItemId,
    });
  }

  async persistSectionEditorChanges(schemaItemId: string): Promise<void> {
    await this.http.post(`/SectionEditor/Save`, {
      schemaItemId,
    });
  }

  async updateProperties(
    schemaItemId: string,
    changes: IPropertyChange[],
  ): Promise<IUpdatePropertiesResult> {
    return (
      await this.http.post(`/PropertyEditor/Update`, {
        schemaItemId,
        changes,
      })
    ).data;
  }

  async getDropDownValues(request: IDropDownRequest): Promise<IDropDownOptions> {
    const options = (await this.http.post<IDropDownOptions>('/DropDown/GetValues', request)).data;
    if (options.error) throw new Error(options.error);
    return options;
  }

  async getCollection(schemaItemId: string, propertyName: string): Promise<ICollectionData> {
    return (
      await this.http.post(`/PropertyEditor/GetCollection`, {
        schemaItemId,
        propertyName,
      })
    ).data;
  }

  async addCollectionMember(
    schemaItemId: string,
    propertyName: string,
    newMember: string,
  ): Promise<ICollectionData> {
    return (
      await this.http.post(`/PropertyEditor/AddCollectionMember`, {
        schemaItemId,
        propertyName,
        newMember,
      })
    ).data;
  }

  async removeCollectionMember(
    schemaItemId: string,
    propertyName: string,
    memberId: string,
  ): Promise<ICollectionData> {
    return (
      await this.http.post(`/PropertyEditor/RemoveCollectionMember`, {
        schemaItemId,
        propertyName,
        memberId,
      })
    ).data;
  }

  async updateCollectionMember(
    schemaItemId: string,
    propertyName: string,
    memberId: string,
    changes: IPropertyChange[],
  ): Promise<ICollectionData> {
    return (
      await this.http.post(`/PropertyEditor/UpdateCollectionMember`, {
        schemaItemId,
        propertyName,
        memberId,
        changes,
      })
    ).data;
  }

  async deleteSchemaItem(schemaItemId: string) {
    await this.http.post('/Model/DeleteSchemaItem', { schemaItemId: schemaItemId });
  }

  async getMenuItems(node: IApiTreeNode): Promise<IMenuItemInfo[]> {
    return (
      await this.http.get(`/Model/GetMenuItems`, {
        params: {
          id: node.origamId,
          nodeText: node.nodeText,
          isNonPersistentItem: node.isNonPersistentItem,
        },
      })
    ).data;
  }

  async getOpenTabs(): Promise<IApiTabData[]> {
    return (await this.http.get(`/Tab/GetOpen`)).data;
  }

  async createNode(
    node: IApiTreeNode,
    typeName: string,
    name?: string | null,
  ): Promise<IApiTabData> {
    const changes: IPropertyChange[] = name
      ? [{ name: 'Name', controlPropertyId: null, value: name }]
      : [];
    return (
      await this.http.post('/Tab/CreateNode', {
        nodeId: node.origamId,
        newTypeName: typeName,
        changes,
      })
    ).data;
  }

  async createGroup(node: IApiTreeNode, name: string): Promise<IApiTreeNode> {
    return (
      await this.http.post('/Model/CreateGroup', {
        nodeId: node.origamId,
        name: name,
      })
    ).data;
  }

  async renameGroup(node: IApiTreeNode, name: string): Promise<IApiTreeNode> {
    return (
      await this.http.post('/Model/RenameGroup', {
        nodeId: node.origamId,
        name: name,
      })
    ).data;
  }

  async deleteGroup(nodeId: string): Promise<IDeleteGroupResult> {
    return (await this.http.post('/Model/DeleteGroup', { nodeId: nodeId })).data;
  }

  async updateSectionEditor(args: {
    schemaItemId: string | undefined;
    name: string;
    selectedDataSourceId: string;
    modelChanges: IModelChange[];
  }): Promise<ISectionEditorModel> {
    return (await this.http.post(`/SectionEditor/Update`, args)).data;
  }

  async createSectionEditorItem(args: {
    editorSchemaItemId: string;
    parentControlSetItemId: string;
    componentType: string;
    fieldName?: string;
    top: number;
    left: number;
  }): Promise<IApiControl> {
    return (await this.http.post('/SectionEditor/CreateItem', args)).data;
  }

  async deleteSectionEditorItem(args: {
    schemaItemIds: string[];
    editorSchemaItemId: string;
  }): Promise<ISectionEditorModel> {
    return (await this.http.post('/SectionEditor/Delete', args)).data;
  }

  async updateScreenEditor(args: {
    schemaItemId: string | undefined;
    name: string;
    selectedDataSourceId: string;
    modelChanges: IModelChange[];
  }): Promise<IScreenEditorModel> {
    return (await this.http.post(`/ScreenEditor/Update`, args)).data;
  }

  async createScreenEditorItem(args: {
    editorSchemaItemId: string;
    parentControlSetItemId: string;
    controlItemId: string;
    top: number;
    left: number;
  }): Promise<IScreenEditorItem> {
    return (await this.http.post('/ScreenEditor/CreateItem', args)).data;
  }

  async deleteScreenEditorItem(args: {
    schemaItemIds: string[];
    editorSchemaItemId: string;
  }): Promise<IScreenEditorModel> {
    return (await this.http.post('/ScreenEditor/Delete', args)).data;
  }

  async loadSections(
    editorSchemaItemId: string,
    sectionIds: string[],
  ): Promise<Record<string, IApiControl>> {
    return (
      await this.http.get(`/ScreenEditor/GetSections`, {
        params: {
          sectionIds: sectionIds,
          editorSchemaItemId: editorSchemaItemId,
        },
      })
    ).data;
  }

  async setVersionCurrent(schemaItemId: string): Promise<void> {
    await this.http.post('/DeploymentScripts/SetVersionCurrent', {
      schemaItemId: schemaItemId,
    });
  }

  async runUpdateScriptActivity(schemaItemId: string): Promise<IRunUpdateScriptActivityResult> {
    return (await this.http.post('/DeploymentScripts/Run', { schemaItemId: schemaItemId })).data;
  }

  async fetchDeploymentScriptsList(platform: string | null): Promise<IDatabaseResultResponse> {
    return (
      await this.http.get('/DeploymentScriptsGenerator/List', {
        params: {
          platform,
        },
      })
    ).data;
  }

  async addToDeployment(request: IAddToDeploymentRequest): Promise<void> {
    await this.http.post('/DeploymentScriptsGenerator/AddToDeployment', request);
  }

  async addToModel(request: IAddToModelRequest): Promise<void> {
    await this.http.post('/DeploymentScriptsGenerator/AddToModel', request);
  }

  async getLookupWizardEntityData(entityId: string): Promise<ILookupWizardEntityData> {
    return (
      await this.http.get('/wizards/lookups/wizard-data', {
        params: { entityId },
      })
    ).data;
  }

  async createLookup(request: ICreateLookupRequest): Promise<ICreateWizardResult> {
    return (await this.http.post('/wizards/lookups', request)).data;
  }

  async createFilter(
    request: import('@api/IArchitectApi').ICreateFilterRequest,
  ): Promise<import('@api/IArchitectApi').ICreateWizardResult> {
    return (await this.http.post('/wizards/filters', request)).data;
  }

  async getScreenWizardData(
    entityId: string,
  ): Promise<import('@api/IArchitectApi').IScreenWizardData> {
    return (
      await this.http.get('/wizards/screens/wizard-data', {
        params: { entityId },
      })
    ).data;
  }

  async createScreen(
    request: import('@api/IArchitectApi').ICreateScreenRequest,
  ): Promise<import('@api/IArchitectApi').ICreateWizardResult> {
    return (await this.http.post('/wizards/screens', request)).data;
  }

  async createWorkQueueClass(
    request: import('@api/IArchitectApi').ICreateWorkQueueRequest,
  ): Promise<import('@api/IArchitectApi').ICreateWizardResult> {
    return (await this.http.post('/wizards/work-queue-classes', request)).data;
  }

  async getDataStructureWizardData(
    entityId: string,
  ): Promise<import('@api/IArchitectApi').IDataStructureWizardData> {
    return (
      await this.http.get('/wizards/data-structures/wizard-data', {
        params: { entityId },
      })
    ).data;
  }

  async createDataStructure(
    request: import('@api/IArchitectApi').ICreateDataStructureRequest,
  ): Promise<import('@api/IArchitectApi').ICreateWizardResult> {
    return (await this.http.post('/wizards/data-structures', request)).data;
  }

  async getScreenFromSectionWizardData(
    screenSectionId: string,
  ): Promise<import('@api/IArchitectApi').IScreenFromSectionWizardData> {
    return (
      await this.http.get('/wizards/screens-from-section/wizard-data', {
        params: { screenSectionId },
      })
    ).data;
  }

  async createScreenFromSection(
    request: import('@api/IArchitectApi').ICreateScreenFromSectionRequest,
  ): Promise<import('@api/IArchitectApi').ICreateWizardResult> {
    return (await this.http.post('/wizards/screens-from-section', request)).data;
  }

  async createMenuItem(
    request: import('@api/IArchitectApi').ICreateMenuItemRequest,
  ): Promise<import('@api/IArchitectApi').ICreateWizardResult> {
    return (await this.http.post('/wizards/menu-items', request)).data;
  }

  async createWorkflowMenuItem(
    request: import('@api/IArchitectApi').ICreateWorkflowMenuItemRequest,
  ): Promise<import('@api/IArchitectApi').ICreateWizardResult> {
    return (await this.http.post('/wizards/workflow-menu-items', request)).data;
  }

  async createDataConstantMenuItem(
    request: import('@api/IArchitectApi').ICreateDataConstantMenuItemRequest,
  ): Promise<import('@api/IArchitectApi').ICreateWizardResult> {
    return (await this.http.post('/wizards/data-constant-menu-items', request)).data;
  }

  async createRole(
    request: import('@api/IArchitectApi').ICreateRoleRequest,
  ): Promise<import('@api/IArchitectApi').ICreateWizardResult> {
    return (await this.http.post('/wizards/roles', request)).data;
  }

  async getLocalizationChildEntityWizardData(
    entityId: string,
  ): Promise<import('@api/IArchitectApi').ILocalizationChildEntityWizardData> {
    return (
      await this.http.get('/wizards/localization-child-entities/wizard-data', {
        params: { entityId },
      })
    ).data;
  }

  async createLocalizationChildEntity(
    request: import('@api/IArchitectApi').ICreateLocalizationChildEntityRequest,
  ): Promise<import('@api/IArchitectApi').ICreateWizardResult> {
    return (await this.http.post('/wizards/localization-child-entities', request)).data;
  }

  async getScreenSectionWizardData(
    entityId: string,
  ): Promise<import('@api/IArchitectApi').IScreenSectionWizardData> {
    return (
      await this.http.get('/wizards/screen-sections/wizard-data', {
        params: { entityId },
      })
    ).data;
  }

  async createScreenSection(
    request: import('@api/IArchitectApi').ICreateScreenSectionRequest,
  ): Promise<import('@api/IArchitectApi').ICreateWizardResult> {
    return (await this.http.post('/wizards/screen-sections', request)).data;
  }

  async getDataStructureSql(
    dataStructureId: string,
  ): Promise<import('@api/IArchitectApi').IGetDataStructureSqlResult> {
    return (await this.http.get(`/wizards/data-structures/${dataStructureId}/sql`)).data;
  }

  async getDataStructureFilterSetSql(
    filterSetId: string,
  ): Promise<import('@api/IArchitectApi').IGetDataStructureFilterSetSqlResult> {
    return (await this.http.get(`/wizards/data-structure-filter-sets/${filterSetId}/sql`)).data;
  }
}

export function simpleErrorHandler(error: any) {
  console.error(error);
}
