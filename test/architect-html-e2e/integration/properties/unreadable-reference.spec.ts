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

import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Page,
} from '@support/fixtures';
import fs from 'node:fs';
import { activatePackage } from '@support/activatePackage';
import { closeAiPanel } from '@support/aiPanel';
import { expectModelFile } from '@support/modelTree';
import {
  awaitPropertyUpdate,
  collectServerErrors,
  expectNoServerErrors,
  fillProperty,
  save,
} from '@support/propertyEditor';
import { modelFilePath, readModelFile, reloadBackend, resetBackend } from '@support/resetBackend';

const ROOT_PACKAGE_ID = '147fa70d-6519-4393-b5d0-87931f9fd609';
const CHAT_ENTITY = ref('478da4a8-dc69-42bb-b10a-7fab3eaa8d6d', 'OrigamChatMessage');
const WIDGETS_GROUP = ref('4d3cf570-0e2a-42a2-8cf7-a8b17318be3d', 'Widgets');
const ROOT_GROUP = ref('016bee9c-18e5-47bd-97cb-76eebabeb911', 'Dimensions');
const COPY_NAME = 'Copy of OrigamChatMessage';
const ROOT_GROUP_DIR = 'Root/DataEntity/Dimensions';
const COPY_FILE = `${ROOT_GROUP_DIR}/${COPY_NAME}.origam`;
const LOST_FIELD_ID = '7ccb6016-26bc-4197-aa03-88476e60f50a';
const CHAT_NOT_LOADED = 'The package Chat is not loaded. Could not find instance with id:';
const ENTITY_NOT_FOUND = `${CHAT_NOT_LOADED} f0d1ff00-2bab-4f75-9cde-eb795e604f4b`;
const FIELD_NOT_FOUND = `${CHAT_NOT_LOADED} ${LOST_FIELD_ID}`;
const FOREIGN_ENTITY_NOT_FOUND = `Referenced Foreign Entity not found in the model: ${ENTITY_NOT_FOUND}`;
const ENTITY_TYPE = 'Origam.Schema.EntityModel.TableMappingItem';
const VIRTUAL_FIELD_TYPE = 'Origam.Schema.EntityModel.DetachedField';
const MISSING_ID = '00000000-0000-0000-0000-00000000dead';
const RULE_NAME = 'WorkQueue_FillRetryValues';
const RULE_FILE = `Root/Rule/Work Queue/${RULE_NAME}.origam`;
const RULE_STRUCTURE_ID = '132fc504-ec51-4a2f-95d3-8c7c775b224c';
const STATE_MACHINES = 'Origam.Schema.WorkflowModel.StateMachineSchemaItemProvider';
const STATE_MACHINE_TYPE = 'Origam.Schema.WorkflowModel.StateMachine';
const STATE_TYPE = 'Origam.Schema.WorkflowModel.StateMachineState';
const STATE_MACHINE_FILE = 'Widgets/WorkflowStateMachine/AllDataTypes.origam';
const ALL_DATA_TYPES_ID = '7a2338f2-7290-4cec-b0ad-2c0ee6386885';
const BOOLEAN_FIELD_ID = 'f5997d8d-384f-4a20-9dc3-490bdc05f791';

interface NodeRef {
  id: string;
  nodeText: string;
  isNonPersistentItem: boolean;
}

function ref(id: string, nodeText: string): NodeRef {
  return { id, nodeText, isNonPersistentItem: false };
}

test.describe('Reference that cannot be found (real backend)', () => {
  test.describe.configure({ mode: 'default', timeout: 45_000 });
  test.use({ actionTimeout: 10_000, navigationTimeout: 20_000 });

  let entityId: string;

  test.beforeEach(async ({ request }) => {
    await resetBackend(request);
    entityId = await moveEntityAwayFromItsReferences(request);
  });

  test('A virtual field shows the reason at the property', async ({ page }) => {
    const serverErrors = collectServerErrors(page);
    await openCopiedEntity(page);
    await page.getByTestId('tree-toggle-Fields').click();

    await page.getByTestId('tree-node-Mentions').dblclick();

    await expect(page.getByTestId('property-input-Name')).toHaveValue('Mentions');
    await expect(selectInput(page, 'ArrayRelation')).toHaveValue(
      'OrigamChatMessageBusinessPartner',
    );
    await expect(page.getByTestId('property-input-ArrayValueField')).toHaveValue(FIELD_NOT_FOUND);
    await expect(page.getByTestId('property-input-ArrayValueField')).toBeDisabled();
    await expect(page.getByTestId('save-button-disabled')).toContainText('Errors: ArrayValueField');
    await expectNoServerErrors(page, serverErrors);
  });

  test('A database field shows the reason and keeps the value that can be found', async ({
    page,
  }) => {
    const serverErrors = collectServerErrors(page);
    await openCopiedEntity(page);
    await page.getByTestId('tree-toggle-Fields').click();

    await page.getByTestId('tree-node-refOrigamChatRoomId').dblclick();

    await expect(page.getByTestId('property-input-Name')).toHaveValue('refOrigamChatRoomId');
    await expect(page.getByTestId('property-input-ForeignKeyEntity')).toHaveValue(
      FOREIGN_ENTITY_NOT_FOUND,
    );
    await expect(selectInput(page, 'ForeignKeyField')).toHaveValue('Id');
    await expect(page.getByTestId('property-label-ForeignKeyField')).not.toHaveAttribute('title');
    await expect(page.getByTestId('save-button-disabled')).toContainText(
      'Errors: ForeignKeyEntity',
    );
    await page.getByTestId('property-select-ForeignKeyField-toggle').click();
    await expect(dropdownOptions(page)).toHaveText([FOREIGN_ENTITY_NOT_FOUND, 'Id']);
    const reasonOverflow = await dropdownOptions(page)
      .first()
      .evaluate(row => row.scrollHeight - row.clientHeight);
    expect(reasonOverflow).toBe(0);
    await expectNoServerErrors(page, serverErrors);
  });

  test('A reference to an item that does not exist names no package', async ({ page, request }) => {
    replaceInModelFile(COPY_FILE, LOST_FIELD_ID, MISSING_ID);
    await reloadBackend(request, 'Root');
    await openCopiedEntity(page);
    await page.getByTestId('tree-toggle-Fields').click();

    await page.getByTestId('tree-node-Mentions').dblclick();

    await expect(page.getByTestId('property-input-ArrayValueField')).toHaveValue(
      `Could not find instance with id: ${MISSING_ID}`,
    );
  });

  test('A rule whose structure cannot be found is validated without it', async ({
    page,
    request,
  }) => {
    replaceInModelFile(RULE_FILE, RULE_STRUCTURE_ID, MISSING_ID);
    await reloadBackend(request, 'Root');
    await page.goto('/');
    await closeAiPanel(page);
    await page.getByTestId('tree-toggle-Business Logic').click();
    await page.getByTestId('tree-toggle-Rules').click();
    await page.getByTestId('tree-toggle-Work Queue').click();
    await page.getByTestId(`tree-node-${RULE_NAME}`).dblclick();
    await expect(page.getByTestId('save-button-disabled').first()).toContainText(
      'Errors: Structure',
    );

    const pendingResponse = page.waitForResponse(response =>
      response.url().includes('/Xslt/Validate'),
    );
    await page.getByText('Validate', { exact: true }).filter({ visible: true }).click();
    const response = await pendingResponse;

    expect(response.status(), await response.text()).toBe(200);
  });

  test('A relationship shows the reason at the property', async ({ page }) => {
    const serverErrors = collectServerErrors(page);
    await openCopiedEntity(page);
    await page.getByTestId('tree-toggle-Relationships').click();

    await page.getByTestId('tree-node-OrigamChatRoom').dblclick();

    await expect(page.getByTestId('property-input-Name')).toHaveValue('OrigamChatRoom');
    await expect(page.getByTestId('property-input-RelatedEntity')).toHaveValue(ENTITY_NOT_FOUND);
    await expect(page.getByTestId('property-label-IsSelfJoin')).not.toHaveAttribute('title');
    await expectNoServerErrors(page, serverErrors);
  });

  test('A key whose list cannot be loaded is saved', async ({ page }) => {
    const serverErrors = collectServerErrors(page);
    await openCopiedEntity(page);
    await page.getByTestId('tree-toggle-Relationships').click();
    await page.getByTestId('tree-toggle-OrigamChatRoom').click();

    await page.getByTestId('tree-node-OrigamChatRoom TransactionKey').dblclick();

    await expect(selectInput(page, 'BaseEntityField')).toHaveValue('refOrigamChatRoomId');
    await expect(selectInput(page, 'RelatedEntityField')).toHaveValue('Id');
    await fillProperty(page, 'Name', 'RenamedKey');
    await save(page);
    expect(readModelFile(COPY_FILE)).toContain('name="RenamedKey"');
    await expectNoServerErrors(page, serverErrors);
  });

  test('The property can be edited once the lost reference is gone', async ({ page }) => {
    await openCopiedEntity(page);
    await page.getByTestId('tree-toggle-Fields').click();
    await page.getByTestId('tree-node-Mentions').dblclick();
    await expect(page.getByTestId('property-input-ArrayValueField')).toBeDisabled();

    await awaitPropertyUpdate(page, async () => {
      await page.getByTestId('property-select-ArrayRelation-toggle').click();
      await dropdownOptions(page).filter({ hasText: '(none)' }).click();
      await selectInput(page, 'ArrayRelation').press('Tab');
    });

    await expect(selectInput(page, 'ArrayValueField')).toBeEnabled();
    await expect(selectInput(page, 'ArrayValueField')).toHaveValue('');
    await save(page);
    expect(readModelFile(COPY_FILE)).not.toContain('arrayValueField');
  });

  test('A save that fails leaves the model as it was', async ({ request }) => {
    const savedFile = readModelFile(COPY_FILE);

    await update(request, entityId, { Name: 'RenamedChatMessage' });
    const failed = await persist(request, entityId);

    expect(failed.status()).toBe(420);
    expect(await failed.json()).toEqual({
      message: `Virtual Field "RenamedChatMessage/Mentions" cannot be saved: ${FIELD_NOT_FOUND}`,
    });
    expect(readModelFile(COPY_FILE)).toBe(savedFile);
    await expectModelFile(`${ROOT_GROUP_DIR}/RenamedChatMessage.origam`, false);
  });

  test('A save is refused when a nested item cannot be written', async ({ request }) => {
    await activatePackage(request, 'Widgets');
    const machineId = await createNode(request, STATE_MACHINES, STATE_MACHINE_TYPE);
    await update(request, machineId, { Entity: ALL_DATA_TYPES_ID });
    await expectSaved(request, machineId);
    const stateId = await createNode(request, machineId, STATE_TYPE);
    await update(request, stateId, { Name: 'Group1', Type: 'Group' });
    await expectSaved(request, stateId);
    const savedFile = readModelFile(STATE_MACHINE_FILE);

    await update(request, machineId, { Field: BOOLEAN_FIELD_ID });
    const failed = await persist(request, machineId);

    expect(failed.status()).toBe(420);
    expect(await failed.text()).toContain('Default substate not set');
    expect(readModelFile(STATE_MACHINE_FILE)).toBe(savedFile);
  });

  test('A new entity is saved once its new field is valid', async ({ request }) => {
    const newEntityId = await createNode(request, ROOT_GROUP.id, ENTITY_TYPE);
    await update(request, newEntityId, { Name: 'BrandNewEntity' });
    const newFieldId = await createNode(request, newEntityId, VIRTUAL_FIELD_TYPE);

    const failed = await persist(request, newFieldId);
    expect(failed.status()).toBe(420);
    expect(await failed.json()).toEqual({
      message: 'Virtual Field "BrandNewEntity/" cannot be saved: Name cannot be empty',
    });
    await expectModelFile(`${ROOT_GROUP_DIR}/BrandNewEntity.origam`, false);

    await update(request, newFieldId, { Name: 'BrandNewField' });
    await expectSaved(request, newFieldId);
    const savedFile = readModelFile(`${ROOT_GROUP_DIR}/BrandNewEntity.origam`);
    expect(savedFile).toContain(newEntityId);
    expect(savedFile).toContain('BrandNewField');
  });
});

async function moveEntityAwayFromItsReferences(request: APIRequestContext): Promise<string> {
  await activatePackage(request, 'Widgets');
  const copied = await request.post('/Model/MoveNode', {
    data: { source: CHAT_ENTITY, target: WIDGETS_GROUP, isCopy: true },
  });
  expect(copied.ok(), await copied.text()).toBeTruthy();
  const { node } = (await copied.json()) as { node: { origamId: string } };

  const moved = await request.post('/Model/MoveNode', {
    data: {
      source: ref(node.origamId, COPY_NAME),
      target: ROOT_GROUP,
      isCopy: false,
      packageId: ROOT_PACKAGE_ID,
    },
  });
  expect(moved.ok(), await moved.text()).toBeTruthy();

  await activatePackage(request, 'Root');
  return node.origamId;
}

function replaceInModelFile(file: string, original: string, replacement: string): void {
  fs.writeFileSync(modelFilePath(file), readModelFile(file).replace(original, replacement));
}

async function openCopiedEntity(page: Page): Promise<void> {
  await page.goto('/');
  await closeAiPanel(page);
  await page.getByTestId('tree-toggle-Data').click();
  await page.getByTestId('tree-toggle-Entities').click();
  await page.getByTestId('tree-toggle-Dimensions').click();
  await page.getByTestId(`tree-toggle-${COPY_NAME}`).click();
}

function dropdownOptions(page: Page) {
  return page.locator('body > ul > li');
}

function selectInput(page: Page, propertyName: string) {
  return page.getByTestId(`property-select-${propertyName}`).locator('input');
}

async function createNode(
  request: APIRequestContext,
  nodeId: string,
  newTypeName: string,
): Promise<string> {
  const response = await request.post('/Tab/CreateNode', { data: { nodeId, newTypeName } });
  expect(response.ok(), await response.text()).toBeTruthy();
  const { node } = (await response.json()) as { node: { origamId: string } };
  return node.origamId;
}

async function update(
  request: APIRequestContext,
  schemaItemId: string,
  values: Record<string, string>,
): Promise<void> {
  const changes = Object.entries(values).map(([name, value]) => ({ name, value }));
  const response = await request.post('/PropertyEditor/Update', {
    data: { schemaItemId, changes },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}

async function expectSaved(request: APIRequestContext, schemaItemId: string): Promise<void> {
  const response = await persist(request, schemaItemId);
  expect(response.ok(), await response.text()).toBeTruthy();
}

function persist(request: APIRequestContext, schemaItemId: string): Promise<APIResponse> {
  return request.post('/Tab/PersistChanges', { data: { schemaItemId } });
}
