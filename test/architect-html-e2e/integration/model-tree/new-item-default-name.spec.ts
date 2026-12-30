/*
Copyright 2005 - 2026 Advantage Solutions, s. r. o.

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

import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { activatePackage } from '@support/activatePackage';
import { closeAiPanel } from '@support/aiPanel';
import { menuItem, openContextMenu } from '@support/modelTree';
import { awaitPropertyUpdate, expectModelFileContent, save } from '@support/propertyEditor';
import { resetBackend } from '@support/resetBackend';

const DATA_STRUCTURE = 'AllDataTypes';
const DATA_STRUCTURE_FILE = 'Widgets/DataStructure/Widgets/AllDataTypes.origam';
const CONCAT_ARGUMENTS_ID = '4a7b62b6-a9b1-4c7e-8427-d9d2363daff9';

const ENTITY = 'EntityModel.EntityModelSchemaItemProvider > EntityModel.TableMappingItem';
const STRUCTURE = 'EntityModel.DataStructureSchemaItemProvider > EntityModel.DataStructure';
const WIDGETS = 'GuiModel.DashboardWidgetsSchemaItemProvider';
const CHARTS = 'GuiModel.ChartSchemaItemProvider';
const STYLES = 'GuiModel.StylesSchemaItemProvider';
const TREES = 'GuiModel.TreeStructureSchemaItemProvider';
const REPORTS = 'GuiModel.ReportSchemaItemProvider';
const PAGES = 'GuiModel.PagesSchemaItemProvider';
const LOOKUP = 'LookupModel.DataLookupSchemaItemProvider > LookupModel.DataServiceDataLookup';
const MENUS = 'MenuModel.MenuSchemaItemProvider';
const WORKFLOW = 'WorkflowModel.WorkflowSchemaItemProvider > WorkflowModel.Workflow';
const WORK_QUEUE =
  'WorkflowModel.WorkQueue.WorkQueueClassSchemaItemProvider > WorkflowModel.WorkQueueClass';

const FIELD_ITEM_NAMES = {
  'EntityModel.EntityFieldSecurityRule': 'NewRowLevelSecurityRule',
  'EntityModel.EntityFieldDependency': 'NewEntityFieldDependency',
  'EntityModel.EntityFieldDynamicLabel': 'NewDynamicLabel',
};
const CONDITION_NAMES = {
  'GuiModel.ScreenCondition': 'NewScreenCondition',
  'GuiModel.ScreenSectionCondition': 'NewScreenSectionCondition',
};
const ACTION_ITEM_NAMES = {
  ...CONDITION_NAMES,
  'GuiModel.EntityUIActionParameterMapping': 'NewEntityUIActionParameterMapping',
};
const WIDGET_NAMES = {
  'GuiModel.PanelDashboardWidget': 'NewPanelDashboardWidget',
  'GuiModel.ChartDashboardWidget': 'NewChartDashboardWidget',
  'GuiModel.DashboardWidgetFolder': 'NewDashboardWidgetFolder',
  'GuiModel.TextDashboardWidget': 'NewTextDashboardWidget',
  'GuiModel.DateDashboardWidget': 'NewDateDashboardWidget',
  'GuiModel.CurrencyDashboardWidget': 'NewCurrencyDashboardWidget',
  'GuiModel.LookupDashboardWidget': 'NewLookupDashboardWidget',
  'GuiModel.CheckBoxDashboardWidget': 'NewCheckBoxDashboardWidget',
  'GuiModel.HorizontalContainerDashboardWidget': 'NewHorizontalContainerDashboardWidget',
  'GuiModel.VerticalContainerDashboardWidget': 'NewVerticalContainerDashboardWidget',
};
const MENU_ITEM_NAMES = {
  'MenuModel.Submenu': '<Submenu_name>',
  'MenuModel.FormReferenceMenuItem': '<ScreenReference_name>',
  'MenuModel.DataConstantReferenceMenuItem': '<DataConstantReference_name>',
  'MenuModel.WorkflowReferenceMenuItem': '<SequentialWorkflowReference_name>',
  'MenuModel.ReportReferenceMenuItem': '<ReportReference_name>',
  'MenuModel.DashboardMenuItem': '<Dashboard_name>',
  'MenuModel.DynamicMenu': '<DynamicMenu_name>',
};
const WORKFLOW_STEP_NAMES = {
  'WorkflowModel.ServiceMethodCallTask': 'NewServiceMethodCallTask',
  'WorkflowModel.UIFormTask': 'NewUIFormTask',
  'WorkflowModel.WorkflowCallTask': 'NewWorkflowCallTask',
  'WorkflowModel.SetWorkflowPropertyTask': 'NewSetWorkflowPropertyTask',
  'WorkflowModel.UpdateContextTask': 'NewUpdateContextTask',
  'WorkflowModel.AcceptContextStoreChangesTask': 'NewAcceptContextStoreChangesTask',
  'WorkflowModel.TransactionWorkflowBlock': 'NewTransactionWorkflowBlock',
  'WorkflowModel.ForeachWorkflowBlock': 'NewForeachWorkflowBlock',
  'WorkflowModel.LoopWorkflowBlock': 'NewLoopWorkflowBlock',
  'WorkflowModel.ContextStore': 'NewContextStore',
  'WorkflowModel.CheckRuleStep': 'NewCheckRuleStep',
  'WorkflowModel.WaitTask': 'NewWaitTask',
};

const DEFAULT_NAMES: Record<string, Record<string, string>> = {
  'EntityModel.DatabaseDataTypeSchemaItemProvider': {
    'EntityModel.DatabaseDataType': 'NewDatabaseDataType',
  },
  'EntityModel.XsltFunctionSchemaItemProvider': {
    'EntityModel.XsltFunctionCollection': 'NewXsltFunctionCollection',
  },
  [ENTITY]: {
    'EntityModel.FieldMappingItem': 'NewFieldMappingItem',
    'EntityModel.DetachedField': 'NewDetachedField',
    'EntityModel.AggregatedColumn': 'NewAggregatedColumn',
    'EntityModel.LookupField': 'NewLookupField',
    'EntityModel.EntityRelationItem': 'NewEntityRelationItem',
    'EntityModel.DatabaseParameter': 'NewDatabaseParameter',
    'EntityModel.EntityFilter': 'NewEntityFilter',
    'EntityModel.DataEntityIndex': 'NewDataEntityIndex',
    'EntityModel.EntitySecurityFilterReference': 'NewEntitySecurityFilterReference',
    'EntityModel.EntitySecurityRule': 'NewEntitySecurityRule',
    'EntityModel.EntityConditionalFormatting': 'NewFormatting',
    'GuiModel.EntityDropdownAction': 'NewEntityDropdownAction',
    'MenuModel.EntityMenuAction': 'NewEntityMenuAction',
    'MenuModel.EntityReportAction': 'NewEntityReportAction',
    'MenuModel.EntityWorkflowAction': 'NewEntityWorkflowAction',
  },
  [`${ENTITY} > EntityModel.FieldMappingItem`]: FIELD_ITEM_NAMES,
  [`${ENTITY} > EntityModel.FunctionCall`]: FIELD_ITEM_NAMES,
  [`${ENTITY} > EntityModel.FunctionCall > EntityModel.FunctionCallParameter`]: {
    'EntityModel.EntityFilterReference': 'NewEntityFilterReference',
    'EntityModel.EntityFilterLookupReference': 'NewEntityFilterLookupReference',
  },
  [`${ENTITY} > MenuModel.EntityMenuAction`]: ACTION_ITEM_NAMES,
  [`${ENTITY} > MenuModel.EntityWorkflowAction`]: {
    ...ACTION_ITEM_NAMES,
    'MenuModel.EntityWorkflowActionScriptCall': 'NewEntityWorkflowActionScriptCall',
  },
  [`${ENTITY} > GuiModel.EntityDropdownAction`]: {
    ...CONDITION_NAMES,
    'MenuModel.EntityMenuAction': 'NewEntityMenuAction',
    'MenuModel.EntityReportAction': 'NewEntityReportAction',
    'MenuModel.EntityWorkflowAction': 'NewEntityWorkflowAction',
  },
  [STRUCTURE]: {
    'EntityModel.DataStructureEntity': 'NewDataStructureEntity',
    'EntityModel.DataStructureFilterSet': 'NewDataStructureFilterSet',
    'EntityModel.DataStructureDefaultSet': 'NewDataStructureDefaultSet',
    'EntityModel.DataStructureTemplateSet': 'NewDataStructureTemplateSet',
    'EntityModel.DataStructureRuleSet': 'NewDataStructureRuleSet',
    'EntityModel.DataStructureSortSet': 'NewDataStructureSortSet',
    SchemaItemParameter: 'NewParameter',
    'WorkflowModel.DataStructureWorkflowMethod': 'NewDataStructureWorkflowMethod',
  },
  [`${STRUCTURE} > EntityModel.DataStructureEntity`]: {
    'EntityModel.DataStructureEntity': 'NewDataStructureEntity',
    'EntityModel.DataStructureColumn': 'NewDataStructureColumn',
  },
  [WIDGETS]: WIDGET_NAMES,
  [`${WIDGETS} > GuiModel.DashboardWidgetFolder`]: {
    ...WIDGET_NAMES,
    'GuiModel.DashboardWidgetParameter': 'NewDashboardWidgetParameter',
  },
  [`${WIDGETS} > GuiModel.TextDashboardWidget`]: {
    'GuiModel.DashboardWidgetParameter': 'NewDashboardWidgetParameter',
  },
  [`${CHARTS} > GuiModel.SvgChart`]: {
    'GuiModel.ChartFormMapping': 'NewChartFormMapping',
  },
  [`${CHARTS} > GuiModel.PieChart`]: {
    'GuiModel.ChartFormMapping': 'NewChartFormMapping',
    'GuiModel.PieSeries': 'NewPieSeries',
  },
  [`${CHARTS} > GuiModel.CartesianChart`]: {
    'GuiModel.ChartFormMapping': 'NewChartFormMapping',
    'GuiModel.CartesianChartVerticalAxis': 'NewCartesianChartVerticalAxis',
    'GuiModel.CartesianChartHorizontalAxis': 'NewCartesianChartHorizontalAxis',
    'GuiModel.ColumnSeries': 'NewColumnSeries',
    'GuiModel.LineSeries': 'NewLineSeries',
  },
  'GuiModel.UserControlSchemaItemProvider > GuiModel.ControlItem': {
    'GuiModel.ControlPropertyItem': 'NewControlPropertyItem',
    'GuiModel.ControlStyleProperty': 'NewControlStyleProperty',
  },
  'GuiModel.KeyboardShortcutsSchemaItemProvider': {
    'GuiModel.KeyboardShortcut': 'NewKeyboardShortcut',
  },
  [STYLES]: { 'GuiModel.UIStyle': 'NewUIStyle' },
  [`${STYLES} > GuiModel.UIStyle`]: { 'GuiModel.UIStyleProperty': 'NewUIStyleProperty' },
  [TREES]: { 'GuiModel.TreeStructure': 'NewTreeStructure' },
  [`${TREES} > GuiModel.TreeStructure`]: { 'GuiModel.TreeStructureNode': 'NewTreeStructureNode' },
  [`${TREES} > GuiModel.TreeStructure > GuiModel.TreeStructureNode`]: {
    'GuiModel.TreeStructureNode': 'NewTreeStructureNode',
  },
  [REPORTS]: {
    'GuiModel.CrystalReport': 'NewCrystalReport',
    'GuiModel.WebReport': 'NewWebReport',
    'GuiModel.PrintItReport': 'NewPrintItReport',
    'GuiModel.ExcelReport': 'NewExcelReport',
    'GuiModel.SSRSReport': 'NewSSRSReport',
    'GuiModel.FileSystemReport': 'NewFileSystemReport',
    'GuiModel.FastReport': 'NewFastReport',
    'GuiModel.XslFOReport': 'NewXslFOReport',
  },
  [`${REPORTS} > GuiModel.WebReport`]: {
    'EntityModel.DefaultValueParameter': 'NewParameter',
    SchemaItemParameter: 'NewParameter',
    'EntityModel.XsltInitialValueParameter': 'NewParameter',
  },
  [PAGES]: {
    'GuiModel.XsltDataPage': 'NewXsltDataPage',
    'GuiModel.FileDownloadPage': 'NewFileDownloadPage',
    'GuiModel.ReportPage': 'NewReportPage',
    'WorkflowModel.WorkflowPage': 'NewWorkflowPage',
  },
  [`${PAGES} > GuiModel.XsltDataPage`]: {
    'GuiModel.PageParameterMapping': 'NewPageParameterMapping',
  },
  [`${PAGES} > WorkflowModel.WorkflowPage`]: {
    'GuiModel.PageParameterMapping': 'NewPageParameterMapping',
    'GuiModel.PageParameterFileMapping': 'NewPageParameterFileMapping',
    'WorkflowModel.RedirectWorkflowPageAction': 'NewRedirectWorkflowPageAction',
  },
  [`${PAGES} > WorkflowModel.WorkflowPage > WorkflowModel.RedirectWorkflowPageAction`]: {
    'WorkflowModel.WorkflowPageActionParameter': 'NewWorkflowPageActionParameter',
  },
  [LOOKUP]: { 'LookupModel.NewRecordScreenBinding': 'NewRecordScreenBinding' },
  [`${LOOKUP} > LookupModel.NewRecordScreenBinding`]: {
    'LookupModel.NewRecordScreenBindingParameterMapping': 'NewParameterMapping',
  },
  [MENUS]: {
    'MenuModel.Menu': 'NewMenu',
    'MenuModel.ContextMenu': 'NewContextMenu',
  },
  [`${MENUS} > MenuModel.Menu`]: MENU_ITEM_NAMES,
  [`${MENUS} > MenuModel.ContextMenu`]: MENU_ITEM_NAMES,
  'MenuModel.DeepLinkCategorySchemaItemProvider': {
    'MenuModel.DeepLinkCategory': 'NewDeepLinkCategory',
  },
  'MenuModel.SearchSchemaItemProvider': {
    'MenuModel.SearchDataSource': 'NewSearchDataSource',
  },
  'RuleModel.RuleSchemaItemProvider': {
    'RuleModel.StartRule': 'NewStartRule',
    'RuleModel.EndRule': 'NewEndRule',
    'RuleModel.EndRuleLookupXPath': 'NewEndRuleLookupXPath',
    'RuleModel.EntityRule': 'NewEntityRule',
    'RuleModel.ComplexDataRule': 'NewComplexDataRule',
    'RuleModel.SimpleDataRule': 'NewSimpleDataRule',
  },
  [WORKFLOW]: WORKFLOW_STEP_NAMES,
  [`${WORKFLOW} > WorkflowModel.TransactionWorkflowBlock`]: {
    ...WORKFLOW_STEP_NAMES,
    'WorkflowModel.WorkflowTaskDependency': 'NewWorkflowTaskDependency',
  },
  [`${WORKFLOW} > WorkflowModel.WaitTask`]: {
    'WorkflowModel.WorkflowTaskDependency': 'NewWorkflowTaskDependency',
  },
  'WorkflowModel.StateMachineSchemaItemProvider > WorkflowModel.StateMachine > WorkflowModel.StateMachineEvent':
    {
      'WorkflowModel.StateMachineEventParameterMapping': 'NewStateMachineEventParameterMapping',
      'WorkflowModel.StateMachineEventFieldDependency': 'NewStateMachineEventFieldDependency',
    },
  [WORK_QUEUE]: {
    'WorkflowModel.WorkQueueClassEntityMapping': 'NewWorkQueueClassEntityMapping',
    'WorkflowModel.WorkQueueWorkflowCommand': 'NewWorkQueueWorkflowCommand',
    'WorkflowModel.WorkqueueLoader': 'NewWorkqueueLoader',
    'WorkflowModel.WorkQueueCustomScreen': 'NewWorkQueueCustomScreen',
  },
  [`${WORK_QUEUE} > WorkflowModel.WorkQueueWorkflowCommand`]: {
    ...CONDITION_NAMES,
    'WorkflowModel.WorkQueueWorkflowCommandParameterMapping':
      'NewWorkQueueWorkflowCommandParameterMapping',
  },
};

test.describe('Default names of new model elements (real backend)', () => {
  test.use({ actionTimeout: 10_000, navigationTimeout: 20_000 });

  test.beforeEach(async ({ request }) => {
    await resetBackend(request);
    await activatePackage(request, 'Widgets');
  });

  for (const typeName of ['DataStructureSortSet', 'DataStructureFilterSet']) {
    test(`names a new ${typeName} after its type`, async ({ page }) => {
      const defaultName = `New${typeName}`;
      await page.goto('/');
      await closeAiPanel(page);
      for (const node of ['Data', 'Data Structures', 'Widgets']) {
        await page.getByTestId(`tree-toggle-${node}`).click();
      }
      await openContextMenu(page, DATA_STRUCTURE);
      await menuItem(page, DATA_STRUCTURE, 'tree-menu-new').getByText('New').click();
      await menuItem(
        page,
        DATA_STRUCTURE,
        `tree-menu-new-Origam.Schema.EntityModel.${typeName}`,
      ).click();

      await expect(page.getByTestId(`tab-${defaultName}`)).toBeVisible();
      await expect(nameInput(page)).toHaveValue(defaultName);

      await save(page);
      await expectModelFileContent(DATA_STRUCTURE_FILE, content =>
        content.includes(`asi:name="${defaultName}"`),
      );
    });
  }

  test('gives every type in DEFAULT_NAMES its default name', async ({ request }) => {
    for (const [path, expectedNames] of Object.entries(DEFAULT_NAMES)) {
      const [provider, ...parentTypes] = path.split(' > ');
      let parentId = `Origam.Schema.${provider}`;
      for (const parentType of parentTypes) {
        parentId = (await createNode(request, parentId, parentType)).id;
      }
      const names: Record<string, string | null> = {};
      for (const type of Object.keys(expectedNames)) {
        names[type] = (await createNode(request, parentId, type)).name;
      }
      expect.soft(names, path).toEqual(expectedNames);
    }
  });

  for (const { type, property, target } of [
    { type: 'EntityModel.FunctionCall', property: 'Function', target: 'Length' },
    { type: 'EntityModel.EntityColumnReference', property: 'Field', target: 'Text1' },
    { type: 'ParameterReference', property: 'Parameter', target: 'parText1' },
    { type: 'EntityModel.DataConstantReference', property: 'DataConstant', target: '_wildcard' },
  ]) {
    test(`leaves a new ${type} unnamed until it takes the name of the chosen ${property}`, async ({
      page,
      request,
    }) => {
      await createNode(request, CONCAT_ARGUMENTS_ID, type);
      await page.goto('/');
      await closeAiPanel(page);
      await expect(nameInput(page)).toHaveValue('');

      await page.getByTestId(`property-select-${property}`).locator('input').fill(target);
      await awaitPropertyUpdate(page, () =>
        page
          .locator('body > ul > li')
          .filter({ hasText: new RegExp(`^${target}$`) })
          .click(),
      );

      await expect(nameInput(page)).toHaveValue(target);
    });
  }
});

function nameInput(page: Page) {
  return page.getByTestId('property-input-Name');
}

async function createNode(
  request: APIRequestContext,
  nodeId: string,
  type: string,
): Promise<{ id: string; name: string | null }> {
  const response = await request.post('/Tab/CreateNode', {
    data: { nodeId, newTypeName: `Origam.Schema.${type}` },
  });
  expect(response.ok(), `${type}: ${await response.text()}`).toBeTruthy();
  const { node, data } = (await response.json()) as {
    node: { origamId: string };
    data: { name: string; value: string | null }[];
  };
  return {
    id: node.origamId,
    name: data.find(property => property.name === 'Name')!.value,
  };
}
