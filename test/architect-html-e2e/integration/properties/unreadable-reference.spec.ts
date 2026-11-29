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
} from '@playwright/test';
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
import { readModelFile, resetBackend } from '@support/resetBackend';

const ROOT_PACKAGE_ID = '147fa70d-6519-4393-b5d0-87931f9fd609';
const CHAT_ENTITY = ref('478da4a8-dc69-42bb-b10a-7fab3eaa8d6d', 'OrigamChatMessage');
const WIDGETS_GROUP = ref('4d3cf570-0e2a-42a2-8cf7-a8b17318be3d', 'Widgets');
const ROOT_GROUP = ref('016bee9c-18e5-47bd-97cb-76eebabeb911', 'Dimensions');
const COPY_NAME = 'Copy of OrigamChatMessage';
const ROOT_GROUP_DIR = 'Root/DataEntity/Dimensions';
const COPY_FILE = `${ROOT_GROUP_DIR}/${COPY_NAME}.origam`;
const ENTITY_NOT_FOUND = 'Could not find instance with id: f0d1ff00-2bab-4f75-9cde-eb795e604f4b';
const FIELD_NOT_FOUND = 'Could not find instance with id: 7ccb6016-26bc-4197-aa03-88476e60f50a';
const FOREIGN_ENTITY_NOT_FOUND = 'Referenced Foreign Entity not found in the model';
const ENTITY_TYPE = 'Origam.Schema.EntityModel.TableMappingItem';
const VIRTUAL_FIELD_TYPE = 'Origam.Schema.EntityModel.DetachedField';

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
    await selectInput(page, 'ForeignKeyField').click();
    await expect(dropdownOptions(page)).toHaveText([FOREIGN_ENTITY_NOT_FOUND, 'Id']);
    await expectNoServerErrors(page, serverErrors);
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
      await selectInput(page, 'ArrayRelation').click();
      await dropdownOptions(page).filter({ hasText: '(none)' }).click();
    });

    await expect(selectInput(page, 'ArrayValueField')).toBeEnabled();
    await expect(selectInput(page, 'ArrayValueField')).toHaveValue('');
    await save(page);
    expect(readModelFile(COPY_FILE)).not.toContain('arrayValueField');
  });

  test('A save that fails leaves the model as it was', async ({ request }) => {
    const savedFile = readModelFile(COPY_FILE);

    await updateName(request, entityId, 'RenamedChatMessage');
    const failed = await persist(request, entityId);

    expect(failed.status()).toBe(420);
    expect(await failed.json()).toEqual({
      message: `Virtual Field "RenamedChatMessage/Mentions" cannot be saved: ${FIELD_NOT_FOUND}`,
    });
    expect(readModelFile(COPY_FILE)).toBe(savedFile);
    await expectModelFile(`${ROOT_GROUP_DIR}/RenamedChatMessage.origam`, false);
  });

  test('A new entity is saved once its new field is valid', async ({ request }) => {
    const newEntityId = await createNode(request, ROOT_GROUP.id, ENTITY_TYPE);
    await updateName(request, newEntityId, 'BrandNewEntity');
    const newFieldId = await createNode(request, newEntityId, VIRTUAL_FIELD_TYPE);

    const failed = await persist(request, newFieldId);
    expect(failed.status()).toBe(420);
    expect(await failed.json()).toEqual({
      message: 'Virtual Field "BrandNewEntity/" cannot be saved: Name cannot be empty',
    });
    await expectModelFile(`${ROOT_GROUP_DIR}/BrandNewEntity.origam`, false);

    await updateName(request, newFieldId, 'BrandNewField');
    const saved = await persist(request, newFieldId);
    expect(saved.ok(), await saved.text()).toBeTruthy();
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

async function updateName(
  request: APIRequestContext,
  schemaItemId: string,
  name: string,
): Promise<void> {
  const response = await request.post('/PropertyEditor/Update', {
    data: { schemaItemId, changes: [{ name: 'Name', value: name }] },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}

function persist(request: APIRequestContext, schemaItemId: string): Promise<APIResponse> {
  return request.post('/Tab/PersistChanges', { data: { schemaItemId } });
}
