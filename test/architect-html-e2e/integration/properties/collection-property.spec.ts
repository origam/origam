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

import { expect, test, type APIRequestContext, type Locator, type Page } from '@support/fixtures';
import { activatePackage } from '@support/activatePackage';
import { closeAiPanel } from '@support/aiPanel';
import {
  awaitPropertyUpdate,
  collectServerErrors,
  expectModelFileContent,
  expectNoServerErrors,
  save,
} from '@support/propertyEditor';
import { resetBackend } from '@support/resetBackend';

const MENU_ACTION = { id: 'ae37c20c-360e-42a8-ba9f-db3b90a99b28', name: 'SingleRecord' };
const WORKFLOW_ACTION = { id: '9e3f4ff0-ec2b-4847-8ce1-99b6bec05190', name: 'Identity_DeleteUser' };
const ACTION_WITHOUT_MAPPINGS = {
  id: 'a901c648-de34-4a81-8bef-016bbe155ec5',
  name: 'LoopTest_True',
};
const DATA_STRUCTURE_RULE = {
  id: '3b7170e2-fae7-4fb1-8f47-8573e1582de1',
  name: 'LabelToModifiedString',
};
const WORK_QUEUE_COMMAND = {
  id: '780a1b21-3043-4fe6-a9a7-8c0648a56ebc',
  name: 'Execute_WorkQueueTest',
};
const ENTITY_WITH_ANCESTORS = { id: '7a2338f2-7290-4cec-b0ad-2c0ee6386885', name: 'AllDataTypes' };
const FORM_TASK = { id: 'f8cd600f-4e03-4a25-a56e-6bce28845d77', name: '01_ShowUI' };
const ORPHANED_ITEM = {
  id: '8add99ac-9c64-4781-81ef-16b7af02fbcc',
  name: 'HuhuParameter-Number',
};
const ENTITY_FILE = 'Widgets/DataEntity/Widgets/AllDataTypes.origam';
const ATTACHMENTS_INTERFACE = {
  id: 'b5ed521a-4f64-4323-baed-6e01ceb2dada',
  name: 'IOrigamAttachments',
};
const ACTIVE_INTERFACE = { id: 'ec35502c-17c8-45b6-bac7-cc0730471f6b', name: 'IActive' };
const BUSINESS_UNIT_INTERFACE = {
  id: 'c26cc2d3-c9b9-4550-90e1-bbb9d45afb8f',
  name: 'IBusinessUnit',
};
const INTERFACE_WITH_ACTIVE_ANCESTOR = {
  id: '8f904896-6095-49c3-b972-f5329b73b3da',
  name: 'IDimension',
};
const XPATH_RULE_ID = '3ae7302d-cb19-4340-934b-1f97582a709e';
const UNSPECIFIED = 'Unspecified';
const SLOW_RESPONSE_MS = 200;
const MEMBER_UPDATE_URL = '**/PropertyEditor/UpdateCollectionMember';
const MEMBER_REMOVAL_URL = '**/PropertyEditor/RemoveCollectionMember';
const REJECTION = 'The change was rejected.';
const FOREIGN_MEMBER_REASON = 'It cannot be changed or removed here.';

test.describe('Collection properties (real backend)', () => {
  test.use({ actionTimeout: 10_000, navigationTimeout: 20_000 });

  let serverErrors: string[];

  test.beforeEach(async ({ page, request }) => {
    await resetBackend(request);
    await activatePackage(request, 'Widgets');
    serverErrors = collectServerErrors(page);
  });

  test.afterEach(async ({ page }) => {
    await expectNoServerErrors(page, serverErrors);
  });

  test('shows the names of the members', async ({ page, request }) => {
    await openEditor(page, request, ENTITY_WITH_ANCESTORS);

    const input = page.getByTestId('property-input-Ancestors');
    await expect(input).toHaveValue(
      /^(IOrigamAttachments, IOrigamEntity2|IOrigamEntity2, IOrigamAttachments)$/u,
    );
    await expect(input).toBeDisabled();
    await expect(page.getByTestId('property-collection-Ancestors')).toBeEnabled();
  });

  test('selects the first member and shows its properties', async ({ page, request }) => {
    await openEditor(page, request, MENU_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');

    await expect(members(dialog)).toHaveCount(1);
    await expect(member(dialog, 'AllDataTypes_parId')).toHaveAttribute('aria-selected', 'true');
    await expect(memberProperty(dialog, 'Name')).toHaveValue('AllDataTypes_parId');
    await expect(memberProperty(dialog, 'Field')).toHaveValue('Id');
  });

  test('shows the properties of the selected member', async ({ page, request }) => {
    await openEditor(page, request, WORKFLOW_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');
    await expect(members(dialog)).toHaveCount(2);

    await member(dialog, 'UserName').click();
    await member(dialog, 'BusinessPartnerId').click();
    await expect(member(dialog, 'BusinessPartnerId')).toHaveAttribute('aria-selected', 'true');
    await expect(member(dialog, 'UserName')).toHaveAttribute('aria-selected', 'false');
    await expect(memberProperty(dialog, 'Name')).toHaveValue('BusinessPartnerId');
    await expect(memberProperty(dialog, 'Field')).toHaveValue('Id');

    await member(dialog, 'UserName').click();
    await expect(member(dialog, 'UserName')).toHaveAttribute('aria-selected', 'true');
    await expect(memberProperty(dialog, 'Name')).toHaveValue('UserName');
    await expect(memberProperty(dialog, 'Field')).toHaveValue('UserName');
  });

  test('renames a dependency by its new field', async ({ page, request }) => {
    await openEditor(page, request, DATA_STRUCTURE_RULE);
    const dialog = await openCollection(page, 'RuleDependencies');
    await expect(member(dialog, 'TagInputSource_Number')).toHaveAttribute('aria-selected', 'true');

    await dialog.getByTestId('property-select-Field').locator('input').fill('Label');
    await awaitPropertyUpdate(page, () => option(page, 'Label').click());

    await expect(members(dialog)).toHaveText(['TagInputSource_Label']);
    await expect(memberProperty(dialog, 'Name')).toHaveValue('TagInputSource_Label');
  });

  test('shows an empty collection without members', async ({ page, request }) => {
    await openEditor(page, request, ACTION_WITHOUT_MAPPINGS);
    await expect(page.getByTestId('property-input-ParameterMappings')).toHaveValue('');

    const dialog = await openCollection(page, 'ParameterMappings');
    await expect(members(dialog)).toHaveCount(0);
    await expect(dialog.locator('[data-test-id^="property-input-"]')).toHaveCount(0);
    await expect(dialog.getByTestId('collection-editor-remove')).toHaveCount(0);
  });

  test('shows only the collection redeclared by a derived type', async ({ page, request }) => {
    await openEditor(page, request, WORK_QUEUE_COMMAND);
    await expect(page.getByTestId('property-input-ParameterMappings')).toHaveCount(1);

    const dialog = await openCollection(page, 'ParameterMappings');
    await expect(member(dialog, 'WQ_TestQueue1')).toHaveAttribute('aria-selected', 'true');
    await expect(memberProperty(dialog, 'Name')).toHaveValue('WQ_TestQueue1');
  });

  test('shows the members added after the editor was opened', async ({ page, request }) => {
    await openEditor(page, request, MENU_ACTION);
    await createParameterMapping(request, MENU_ACTION.id, 'NewMapping', 'Name');

    const dialog = await openCollection(page, 'ParameterMappings');
    await expect(members(dialog)).toHaveCount(2);
    await member(dialog, 'NewMapping').click();
    await expect(memberProperty(dialog, 'Name')).toHaveValue('NewMapping');
    await expect(memberProperty(dialog, 'Field')).toHaveValue('Name');
    await expect(page.getByTestId('property-input-ParameterMappings')).toHaveValue(/NewMapping/u);
  });

  test('allows changing only the ancestor in an ancestor row', async ({ page, request }) => {
    await openEditor(page, request, ENTITY_WITH_ANCESTORS);
    const dialog = await openCollection(page, 'Ancestors');

    await member(dialog, 'IOrigamEntity2').click();
    await expect(ancestorField(dialog)).toHaveValue('IOrigamEntity2');
    await expect(ancestorField(dialog)).toBeEnabled();
    await expect(dialog.locator('[data-test-id^="property-input-"]:enabled')).toHaveCount(0);
    await expect(dialog.locator('[data-test-id^="property-checkbox-"]:enabled')).toHaveCount(0);
  });

  test('shows a nested collection without changing it', async ({ page, request }) => {
    await openEditor(page, request, ENTITY_WITH_ANCESTORS);
    const dialog = await openCollection(page, 'Ancestors');
    await member(dialog, 'IOrigamEntity2').click();
    await expect(memberProperty(dialog, 'ParentFolderIds')).toHaveValue(/package.*group/u);
    await dialog.getByTestId('property-collection-ParentFolderIds').click();

    const nestedDialog = page.getByTestId('collection-editor').nth(1);
    await expect(members(nestedDialog)).toHaveText([/^\[package, /u, /^\[group, /u]);
    await expect(memberProperty(nestedDialog, 'Key')).toHaveValue('package');
    await members(nestedDialog).last().click();
    await expect(memberProperty(nestedDialog, 'Key')).toHaveValue('group');
    await expect(nestedDialog.locator('[data-test-id^="property-input-"]:enabled')).toHaveCount(0);
    await expect(nestedDialog.getByTestId('collection-editor-add')).toHaveCount(0);
    await expect(nestedDialog.getByTestId('collection-editor-remove')).toHaveCount(0);

    await page.getByTestId('collection-editor-close').last().click();
    await expect(dialog).toHaveCount(1);
    await expect(member(dialog, 'IOrigamEntity2')).toHaveAttribute('aria-selected', 'true');
  });

  test('applies a typed ancestor before its row can be left', async ({ page, request }) => {
    await openEditor(page, request, ENTITY_WITH_ANCESTORS);
    const dialog = await openCollection(page, 'Ancestors');
    await member(dialog, ATTACHMENTS_INTERFACE.name).click();

    const sendOptions = await holdRequests(page, '**/DropDown/GetValues', 1);
    await ancestorField(dialog).fill(ACTIVE_INTERFACE.name);
    await member(dialog, 'IOrigamEntity2').click();
    await dialog.getByTestId('collection-editor-add').click();
    await dialog.getByTestId('collection-editor-remove').click();
    await page.getByTestId('collection-editor-close').click();
    sendOptions();

    await expect(member(dialog, ACTIVE_INTERFACE.name)).toHaveAttribute('aria-selected', 'true');
    await expect(members(dialog)).toHaveCount(2);
    await closeCollection(page);
    await expect(page.getByTestId(`tab-dirty-${ENTITY_WITH_ANCESTORS.name}`)).toBeVisible();
  });

  test('closes the dialog when a referenced element is opened', async ({ page, request }) => {
    await openEditor(page, request, ENTITY_WITH_ANCESTORS);
    const dialog = await openCollection(page, 'Ancestors');

    await member(dialog, ATTACHMENTS_INTERFACE.name).click();
    await dialog.getByTestId('property-open-Ancestor').click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId(`tab-${ATTACHMENTS_INTERFACE.name}`)).toHaveClass(/activeTab/u);
    await expect(page.getByTestId(`tab-dirty-${ENTITY_WITH_ANCESTORS.name}`)).toHaveCount(0);
  });

  test('opens a referenced element after the last change is confirmed', async ({
    page,
    request,
  }) => {
    await openEditor(page, request, ENTITY_WITH_ANCESTORS);
    const dialog = await openCollection(page, 'Ancestors');
    await member(dialog, ATTACHMENTS_INTERFACE.name).click();

    const sendAnswers = await holdRequests(page, MEMBER_UPDATE_URL, 1);
    await chooseAncestor(dialog, ACTIVE_INTERFACE.name);
    await dialog.getByTestId('property-open-Ancestor').click();
    await expect(dialog).toBeVisible();
    sendAnswers();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId(`tab-${ACTIVE_INTERFACE.name}`)).toHaveClass(/activeTab/u);
    await expect(page.getByTestId(`tab-dirty-${ENTITY_WITH_ANCESTORS.name}`)).toBeVisible();
  });

  test('shows an ancestor that cannot be inherited any more', async ({ page, request }) => {
    await changeAndSave(request, ATTACHMENTS_INTERFACE.id, { name: 'Inheritable', value: 'false' });
    await openEditor(page, request, ENTITY_WITH_ANCESTORS);
    const dialog = await openCollection(page, 'Ancestors');

    await member(dialog, ATTACHMENTS_INTERFACE.name).click();
    await expect(ancestorField(dialog)).toHaveValue(ATTACHMENTS_INTERFACE.name);
  });

  test('opens a single dialog on a double click', async ({ page, request }) => {
    await openEditor(page, request, MENU_ACTION);

    await page.getByTestId('property-collection-ParameterMappings').dblclick();
    await page.waitForLoadState('networkidle');
    await expect(page.getByTestId('collection-editor')).toHaveCount(1);
  });

  test('sends only the names of the members with the editor', async ({ request }) => {
    const response = await request.post('/Tab/Open', { data: { schemaItemId: MENU_ACTION.id } });
    expect(response.ok(), await response.text()).toBeTruthy();
    const properties: { name: string; type: string; value: unknown }[] = (await response.json())
      .data;

    const mappings = properties.find(property => property.name === 'ParameterMappings');
    expect(mappings?.type).toBe('collection');
    expect(mappings?.value).toBe('AllDataTypes_parId');
  });

  test('rejects a property that is not a collection', async ({ request }) => {
    const response = await request.post('/PropertyEditor/GetCollection', {
      data: { schemaItemId: MENU_ACTION.id, propertyName: 'Name' },
    });
    expect(response.status()).toBe(420);
    expect(await response.text()).toContain('Name is not a collection property.');
  });

  test('closes without changing the model', async ({ page, request }) => {
    await openEditor(page, request, MENU_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');

    await page.getByTestId('collection-editor-close').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('save-button-disabled')).toBeVisible();
    await expect(page.getByTestId(`tab-dirty-${MENU_ACTION.name}`)).toHaveCount(0);
  });

  test('adds a member and saves it with the element', async ({ page, request }) => {
    await openEditor(page, request, MENU_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');

    await dialog.getByTestId('collection-editor-add').click();
    await expect(members(dialog)).toHaveCount(2);
    await expect(member(dialog, 'Parameter Mapping')).toHaveAttribute('aria-selected', 'true');
    await expect(dialog.getByTestId('property-label-Name')).toHaveAttribute('title', /empty/u);
    await typeText(dialog, 'Name', 'NewMapping');
    await typeText(dialog, 'Field', 'Text1');
    await expect(member(dialog, 'NewMapping')).toHaveAttribute('aria-selected', 'true');
    await closeCollection(page);

    await expect(page.getByTestId('property-input-ParameterMappings')).toHaveValue(
      'AllDataTypes_parId, NewMapping',
    );
    await expectModelFileContent(ENTITY_FILE, content => !content.includes('NewMapping'));
    await save(page);
    await expectModelFileContent(
      ENTITY_FILE,
      content => content.includes('asi:name="NewMapping"') && content.includes('field="Text1"'),
    );
  });

  test('saves everything typed right before Ctrl+S in the dialog', async ({ page, request }) => {
    await openEditor(page, request, MENU_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');
    await memberProperty(dialog, 'Name').fill('New');
    await expect(page.getByTestId(`tab-dirty-${MENU_ACTION.name}`)).toBeVisible();

    await slowDownMemberUpdates(page);
    await memberProperty(dialog, 'Name').pressSequentially('Mapping');
    await page.keyboard.press('Control+s');

    await expect(page.getByTestId(`tab-dirty-${MENU_ACTION.name}`)).toHaveCount(0);
    await expectModelFileContent(ENTITY_FILE, content => content.includes('asi:name="NewMapping"'));
  });

  test('saves the first change when Ctrl+S follows at once', async ({ page, request }) => {
    await openEditor(page, request, MENU_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');

    const sendAnswers = await holdRequests(page, MEMBER_UPDATE_URL, 1);
    await memberProperty(dialog, 'Name').fill('RenamedMapping');
    await page.keyboard.press('Control+s');
    await expect(page.getByTestId(`tab-dirty-${MENU_ACTION.name}`)).toBeVisible();
    sendAnswers();

    await expect(page.getByTestId(`tab-dirty-${MENU_ACTION.name}`)).toHaveCount(0);
    await expectModelFileContent(ENTITY_FILE, content =>
      content.includes('asi:name="RenamedMapping"'),
    );
  });

  test('returns a failed change to the confirmed value and does not save', async ({
    page,
    request,
  }) => {
    await openEditor(page, request, MENU_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');
    await memberProperty(dialog, 'Name').fill('ConfirmedMapping');
    await expect(member(dialog, 'ConfirmedMapping')).toBeVisible();

    const saveRequests: string[] = [];
    page.on('request', sentRequest => {
      if (sentRequest.url().endsWith('/Tab/PersistChanges')) {
        saveRequests.push(sentRequest.url());
      }
    });
    const sendAnswers = await holdRequests(page, MEMBER_UPDATE_URL);
    await memberProperty(dialog, 'Name').pressSequentially('Rejected');
    await page.keyboard.press('Control+s');
    sendAnswers();
    await dismissRejection(page);

    await expect(memberProperty(dialog, 'Name')).toHaveValue('ConfirmedMapping');
    expect(saveRequests).toEqual([]);

    await page.keyboard.press('Control+s');
    await expect(page.getByTestId(`tab-dirty-${MENU_ACTION.name}`)).toHaveCount(0);
    await expectModelFileContent(ENTITY_FILE, content =>
      content.includes('asi:name="ConfirmedMapping"'),
    );
  });

  test('shows the saved value when the answers to a change were lost', async ({
    page,
    request,
  }) => {
    await openEditor(page, request, MENU_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');
    await memberProperty(dialog, 'Name').fill('ConfirmedMapping');
    await expect(member(dialog, 'ConfirmedMapping')).toBeVisible();

    await page.route('**/PropertyEditor/*', async route => {
      await route.fetch();
      await route.abort();
    });
    await memberProperty(dialog, 'Name').fill('AppliedMapping');
    await page.getByRole('button', { name: 'Ok', exact: true }).click();
    await expect(memberProperty(dialog, 'Name')).toHaveValue('ConfirmedMapping');
    await closeCollection(page);
    await page.unroute('**/PropertyEditor/*');
    await openCollection(page, 'Ancestors');
    await closeCollection(page);

    await save(page);
    await expect(page.getByTestId('property-input-ParameterMappings')).toHaveValue(
      'AppliedMapping',
    );
    await expectModelFileContent(ENTITY_FILE, content =>
      content.includes('asi:name="AppliedMapping"'),
    );
  });

  test('stays open when the last change fails', async ({ page, request }) => {
    await openEditor(page, request, MENU_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');

    const sendAnswers = await holdRequests(page, MEMBER_UPDATE_URL);
    await memberProperty(dialog, 'Name').fill('RejectedMapping');
    await page.getByTestId('collection-editor-close').click();
    sendAnswers();
    await dismissRejection(page);

    await expect(memberProperty(dialog, 'Name')).toHaveValue('AllDataTypes_parId');
    await closeCollection(page);
    await expect(page.getByTestId('save-button-disabled')).toBeVisible();
    await expect(page.getByTestId(`tab-dirty-${MENU_ACTION.name}`)).toHaveCount(0);
  });

  test('stays open when a change made after Close fails', async ({ page, request }) => {
    await openEditor(page, request, MENU_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');

    const sendAnswers = await holdRequests(page, MEMBER_UPDATE_URL, 1);
    await memberProperty(dialog, 'Name').fill('ConfirmedMapping');
    await page.getByTestId('collection-editor-close').click();
    await memberProperty(dialog, 'Name').fill('RejectedMapping');
    sendAnswers();
    await dismissRejection(page);

    await expect(memberProperty(dialog, 'Name')).toHaveValue('ConfirmedMapping');
  });

  test('selects another member when a change of a removed one fails', async ({ page, request }) => {
    await openEditor(page, request, MENU_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');
    await dialog.getByTestId('collection-editor-add').click();
    await expect(member(dialog, 'Parameter Mapping')).toHaveAttribute('aria-selected', 'true');

    const sendAnswers = await holdRequests(page, MEMBER_REMOVAL_URL, 1);
    await dialog.getByTestId('collection-editor-remove').click();
    await memberProperty(dialog, 'Name').fill('RemovedMapping');
    sendAnswers();
    await page.getByRole('button', { name: 'Ok', exact: true }).click();

    await expect(members(dialog)).toHaveText(['AllDataTypes_parId']);
    await expect(member(dialog, 'AllDataTypes_parId')).toHaveAttribute('aria-selected', 'true');
  });

  test('keeps everything typed right before the dialog is closed', async ({ page, request }) => {
    await openEditor(page, request, MENU_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');
    await memberProperty(dialog, 'Name').fill('New');

    await slowDownMemberUpdates(page);
    await memberProperty(dialog, 'Name').pressSequentially('Mapping');
    await closeCollection(page);

    await openCollection(page, 'ParameterMappings');
    await expect(member(dialog, 'NewMapping')).toBeVisible();
  });

  test('adds a single member on a double click', async ({ page, request }) => {
    await openEditor(page, request, MENU_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');

    await dialog.getByTestId('collection-editor-add').dblclick();
    await page.waitForLoadState('networkidle');
    await expect(members(dialog)).toHaveCount(2);
  });

  test('offers the parameters that are not mapped yet', async ({ page, request }) => {
    await activatePackage(request, 'Security');
    await waitForReferenceIndex(request);
    await openEditor(page, request, WORKFLOW_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');
    await expect(newMember(dialog)).toHaveValue('UserProfile_New');

    await member(dialog, 'UserName').click();
    await dialog.getByTestId('collection-editor-remove').click();
    await expect(members(dialog)).toHaveText(['BusinessPartnerId']);
    await chooseNewMember(dialog, 'UserName');
    await dialog.getByTestId('collection-editor-add').click();

    await expect(members(dialog)).toHaveText(['BusinessPartnerId', 'UserName']);
    await expect(memberProperty(dialog, 'Field')).toHaveValue('');
    await expect(newMember(dialog)).toHaveValue('UserProfile_New');
  });

  test('changes only the members of the active package', async ({ page, request }) => {
    await openEditor(page, request, WORKFLOW_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');
    await expect(readOnlyReason(dialog)).toContainText('belongs to package "Security"');
    await expect(memberProperty(dialog, 'Name')).toBeDisabled();
    await expect(memberProperty(dialog, 'Field')).toBeDisabled();
    await expect(dialog.getByTestId('property-select-Type').locator('input')).toBeDisabled();
    await expect(dialog.getByTestId('collection-editor-remove')).toBeDisabled();

    const { members: foreignMembers } = await getCollection(
      request,
      WORKFLOW_ACTION.id,
      'ParameterMappings',
    );
    const foreignMember = {
      schemaItemId: WORKFLOW_ACTION.id,
      propertyName: 'ParameterMappings',
      memberId: foreignMembers[0].id,
    };
    const updateResponse = await updateMember(request, {
      ...foreignMember,
      changes: [{ name: 'Field', value: 'Name' }],
    });
    expect(updateResponse.status()).toBe(420);
    expect(await updateResponse.text()).toContain(FOREIGN_MEMBER_REASON);
    const removalResponse = await removeMember(request, foreignMember);
    expect(removalResponse.status()).toBe(420);
    expect(await removalResponse.text()).toContain(FOREIGN_MEMBER_REASON);

    await dialog.getByTestId('collection-editor-add').click();
    await expect(member(dialog, 'UserProfile_New')).toHaveAttribute('aria-selected', 'true');
    await expect(readOnlyReason(dialog)).toHaveCount(0);
    await typeText(dialog, 'Field', 'Name');
    await dialog.getByTestId('collection-editor-remove').click();
    await expect(members(dialog)).toHaveCount(2);
  });

  test('does not remove a member that is referenced', async ({ page, request }) => {
    await waitForReferenceIndex(request);
    await createParameterMapping(request, MENU_ACTION.id, 'ReferencedMapping', 'Name');
    const { members: mappings } = await getCollection(request, MENU_ACTION.id, 'ParameterMappings');
    const referencedMapping = mappings.find(mapping => mapping.name === 'ReferencedMapping')!;
    await changeAndSave(request, XPATH_RULE_ID, {
      name: 'XPath',
      value: `/row/@Id = "${referencedMapping.id}"`,
    });
    await openEditor(page, request, MENU_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');

    await member(dialog, 'ReferencedMapping').click();
    await dialog.getByTestId('collection-editor-remove').click();
    await expect(page.getByText('It is referenced by other items.')).toBeVisible();
    await page.getByRole('button', { name: 'Ok', exact: true }).click();

    await expect(member(dialog, 'ReferencedMapping')).toHaveAttribute('aria-selected', 'true');
    await closeCollection(page);
    await expect(page.getByTestId(`tab-dirty-${MENU_ACTION.name}`)).toHaveCount(0);
  });

  test('removes the last member and saves the element', async ({ page, request }) => {
    await waitForReferenceIndex(request);
    await openEditor(page, request, MENU_ACTION);
    const dialog = await openCollection(page, 'ParameterMappings');

    await dialog.getByTestId('collection-editor-remove').click();
    await expect(members(dialog)).toHaveCount(0);
    await expect(dialog.locator('[data-test-id^="property-input-"]')).toHaveCount(0);
    await closeCollection(page);

    await expect(page.getByTestId('property-input-ParameterMappings')).toHaveValue('');
    await expectModelFileContent(ENTITY_FILE, content =>
      content.includes('asi:name="AllDataTypes_parId"'),
    );
    await save(page);
    await expectModelFileContent(
      ENTITY_FILE,
      content => !content.includes('asi:name="AllDataTypes_parId"'),
    );
  });

  test('adds a chosen kind of a refresh parameter', async ({ page, request }) => {
    await activatePackage(request, 'Security');
    await openEditor(page, request, FORM_TASK);
    const dialog = await openCollection(page, 'RefreshParameters');

    await chooseNewMember(dialog, 'System Function Call');
    await dialog.getByTestId('collection-editor-add').click();

    await expect(members(dialog)).toHaveText(['NewSystemFunctionCall']);
    await expect(dialog.getByTestId('property-select-Function')).toBeVisible();
  });

  test('refuses to save an incomplete member', async ({ page, request }) => {
    await openEditor(page, request, ACTION_WITHOUT_MAPPINGS);
    const dialog = await openCollection(page, 'ParameterMappings');
    await dialog.getByTestId('collection-editor-add').click();
    await expect(member(dialog, 'i')).toHaveAttribute('aria-selected', 'true');
    await closeCollection(page);

    await page.getByTestId('save-button').click();
    await expect(page.getByText('Field cannot be empty')).toBeVisible();
  });

  test('replaces an ancestor of an entity', async ({ page, request }) => {
    await openEditor(page, request, ENTITY_WITH_ANCESTORS);
    const dialog = await openCollection(page, 'Ancestors');

    await member(dialog, ATTACHMENTS_INTERFACE.name).click();
    await chooseAncestor(dialog, ACTIVE_INTERFACE.name);
    await expect(members(dialog)).toHaveCount(2);
    await expect(member(dialog, ACTIVE_INTERFACE.name)).toHaveAttribute('aria-selected', 'true');
    await expect(ancestorField(dialog)).toHaveValue(ACTIVE_INTERFACE.name);
    await closeCollection(page);

    await save(page);
    await expectModelFileContent(
      ENTITY_FILE,
      content =>
        content.includes(ACTIVE_INTERFACE.id) && !content.includes(ATTACHMENTS_INTERFACE.id),
    );
  });

  test('adds an ancestor chosen in an unspecified row', async ({ page, request }) => {
    await openEditor(page, request, ENTITY_WITH_ANCESTORS);
    const dialog = await openCollection(page, 'Ancestors');
    await expect(newMember(dialog)).toHaveCount(0);

    await dialog.getByTestId('collection-editor-add').click();
    await expect(members(dialog)).toHaveCount(3);
    await expect(member(dialog, UNSPECIFIED)).toHaveAttribute('aria-selected', 'true');
    await expect(ancestorField(dialog)).toHaveValue('');
    await expect(dialog.getByTestId('property-label-Ancestor')).toHaveAttribute('title', /empty/u);

    const [firstOfferedName] = await getOfferedNames(
      request,
      ENTITY_WITH_ANCESTORS.id,
      'Ancestors',
    );
    await dialog.getByTestId('property-select-Ancestor-toggle').click();
    await expect(page.locator('body > ul > li').first()).toHaveText(firstOfferedName);

    await chooseAncestor(dialog, ACTIVE_INTERFACE.name);
    await expect(member(dialog, UNSPECIFIED)).toHaveCount(0);
    await expect(members(dialog)).toHaveCount(3);
    await expect(member(dialog, ACTIVE_INTERFACE.name)).toHaveAttribute('aria-selected', 'true');
    await expect(ancestorField(dialog)).toHaveValue(ACTIVE_INTERFACE.name);
    await closeCollection(page);

    await save(page);
    await expectModelFileContent(ENTITY_FILE, content => content.includes(ACTIVE_INTERFACE.id));
  });

  test('saves an ancestor that was removed and added back', async ({ page, request }) => {
    await openEditor(page, request, ENTITY_WITH_ANCESTORS);
    const dialog = await openCollection(page, 'Ancestors');

    await member(dialog, ATTACHMENTS_INTERFACE.name).click();
    await dialog.getByTestId('collection-editor-remove').click();
    await expect(members(dialog)).toHaveText(['IOrigamEntity2']);
    await dialog.getByTestId('collection-editor-add').click();
    await chooseAncestor(dialog, ATTACHMENTS_INTERFACE.name);
    await expect(members(dialog)).toHaveText(['IOrigamEntity2', ATTACHMENTS_INTERFACE.name]);
    await closeCollection(page);

    await save(page);
    await expectModelFileContent(
      ENTITY_FILE,
      content => content.split(ATTACHMENTS_INTERFACE.id).length === 2,
    );
  });

  test('does not leave an ancestor unspecified', async ({ page, request }) => {
    await openEditor(page, request, ENTITY_WITH_ANCESTORS);
    const dialog = await openCollection(page, 'Ancestors');
    const warning = page.getByRole('status').filter({ hasText: 'The ancestor is not chosen' });

    await dialog.getByTestId('collection-editor-add').click();
    await expect(member(dialog, UNSPECIFIED)).toHaveCount(1);
    await dialog.getByTestId('collection-editor-add').click();
    await expect(warning).toHaveCount(1);
    await expect(member(dialog, UNSPECIFIED)).toHaveCount(1);

    for (const leaveDialog of ['collection-editor-close', 'property-open-Ancestor']) {
      await member(dialog, 'IOrigamEntity2').click();
      await page.getByTestId(leaveDialog).click();
      await expect(warning).toHaveCount(1);
      await expect(member(dialog, UNSPECIFIED)).toHaveAttribute('aria-selected', 'true');
    }
    await expect(page.getByTestId('tab-IOrigamEntity2')).toHaveCount(0);

    await dialog.getByTestId('collection-editor-remove').click();
    await expect(members(dialog)).toHaveCount(2);
    await closeCollection(page);
    await expect(page.getByTestId('save-button-disabled')).toBeVisible();
    await expect(page.getByTestId(`tab-dirty-${ENTITY_WITH_ANCESTORS.name}`)).toHaveCount(0);
  });

  test('rejects an ancestor that is empty or not offered', async ({ request }) => {
    const collection = await getCollection(request, ENTITY_WITH_ANCESTORS.id, 'Ancestors');

    for (const change of [
      { name: 'Ancestor', value: null },
      { name: 'Ancestor', value: '' },
      { name: 'Ancestor', value: ENTITY_WITH_ANCESTORS.id },
      { name: 'Id', value: ACTIVE_INTERFACE.id },
    ]) {
      const response = await updateMember(request, {
        schemaItemId: ENTITY_WITH_ANCESTORS.id,
        propertyName: 'Ancestors',
        memberId: collection.members[0].id,
        changes: [change],
      });
      expect(response.status()).toBe(420);
      expect(await response.text()).toContain('is not one of the values offered');
    }
  });

  test('offers no ancestors to a child item', async ({ page, request }) => {
    await openEditor(page, request, MENU_ACTION);
    const dialog = await openCollection(page, 'Ancestors');

    await expect(dialog.getByTestId('collection-editor-add')).toHaveCount(0);
    await expect(dialog.getByTestId('collection-editor-remove')).toHaveCount(0);
  });

  test('keeps the ancestors of an element from another package', async ({ page, request }) => {
    await openEditor(page, request, INTERFACE_WITH_ACTIVE_ANCESTOR);
    const dialog = await openCollection(page, 'Ancestors');

    await member(dialog, ACTIVE_INTERFACE.name).click();
    await expect(readOnlyReason(dialog)).toContainText('belongs to package "Root"');
    await expect(ancestorField(dialog)).toHaveValue(ACTIVE_INTERFACE.name);
    await expect(ancestorField(dialog)).toBeDisabled();
    await expect(dialog.getByTestId('collection-editor-remove')).toBeDisabled();
    await expect(dialog.getByTestId('collection-editor-add')).toHaveCount(0);

    const response = await addMember(request, {
      schemaItemId: INTERFACE_WITH_ACTIVE_ANCESTOR.id,
      propertyName: 'Ancestors',
      newMember: ATTACHMENTS_INTERFACE.id,
    });
    expect(response.status()).toBe(420);
    expect(await response.text()).toContain('is not one of the values offered');
  });

  test('offers no ancestors to an item without a provider', async ({ request }) => {
    expect(await getOfferedNames(request, ORPHANED_ITEM.id, 'Ancestors')).toEqual([]);
  });

  test('does not offer an ancestor that would inherit from itself', async ({ request }) => {
    await activatePackage(request, 'Root');
    const offeredToActive = await getOfferedNames(request, ACTIVE_INTERFACE.id, 'Ancestors');
    expect(offeredToActive).toContain(BUSINESS_UNIT_INTERFACE.name);
    expect(offeredToActive).not.toContain(ACTIVE_INTERFACE.name);
    expect(offeredToActive).not.toContain(INTERFACE_WITH_ACTIVE_ANCESTOR.name);
    expect(await getOfferedNames(request, BUSINESS_UNIT_INTERFACE.id, 'Ancestors')).toContain(
      ACTIVE_INTERFACE.name,
    );

    const response = await addMember(request, {
      schemaItemId: ACTIVE_INTERFACE.id,
      propertyName: 'Ancestors',
      newMember: BUSINESS_UNIT_INTERFACE.id,
    });
    expect(response.ok(), await response.text()).toBeTruthy();

    expect(await getOfferedNames(request, BUSINESS_UNIT_INTERFACE.id, 'Ancestors')).not.toContain(
      ACTIVE_INTERFACE.name,
    );
    const rejectedResponse = await addMember(request, {
      schemaItemId: BUSINESS_UNIT_INTERFACE.id,
      propertyName: 'Ancestors',
      newMember: ACTIVE_INTERFACE.id,
    });
    expect(rejectedResponse.status()).toBe(420);
    expect(await rejectedResponse.text()).toContain('is not one of the values offered');
  });
});

async function openEditor(
  page: Page,
  request: APIRequestContext,
  item: { id: string; name: string },
): Promise<void> {
  const response = await request.post('/Tab/Open', { data: { schemaItemId: item.id } });
  expect(response.ok(), await response.text()).toBeTruthy();
  await page.goto('/');
  await closeAiPanel(page);
  await expect(page.getByTestId('property-input-Name')).toHaveValue(item.name);
}

async function createParameterMapping(
  request: APIRequestContext,
  actionId: string,
  name: string,
  field: string,
): Promise<void> {
  const response = await request.post('/Tab/CreateNode', {
    data: {
      nodeId: actionId,
      newTypeName: 'Parameter Mapping',
      changes: [
        { name: 'Name', value: name },
        { name: 'Field', value: field },
      ],
      persist: true,
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  expect((await response.json()).discarded).toBeFalsy();
}

async function openCollection(page: Page, propertyName: string): Promise<Locator> {
  await page.getByTestId(`property-collection-${propertyName}`).click();
  const dialog = page.getByTestId('collection-editor');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function closeCollection(page: Page): Promise<void> {
  await page.getByTestId('collection-editor-close').click();
  await expect(page.getByTestId('collection-editor')).toHaveCount(0);
}

function members(dialog: Locator): Locator {
  return dialog.locator('[data-test-id^="collection-member-"]');
}

function member(dialog: Locator, name: string): Locator {
  return dialog.getByTestId(`collection-member-${name}`);
}

function memberProperty(dialog: Locator, propertyName: string): Locator {
  return dialog.getByTestId(`property-input-${propertyName}`);
}

function readOnlyReason(dialog: Locator): Locator {
  return dialog.getByTestId('collection-editor-read-only');
}

function newMember(dialog: Locator): Locator {
  return dialog.getByTestId('collection-editor-new-member').locator('input');
}

async function chooseNewMember(dialog: Locator, name: string): Promise<void> {
  await dialog.getByTestId('collection-editor-new-member-toggle').click();
  await option(dialog.page(), name).click();
}

function ancestorField(dialog: Locator): Locator {
  return dialog.getByTestId('property-select-Ancestor').locator('input');
}

async function chooseAncestor(dialog: Locator, name: string): Promise<void> {
  await ancestorField(dialog).fill(name);
  await option(dialog.page(), name).click();
}

function option(page: Page, name: string): Locator {
  return page.locator('body > ul > li').filter({ hasText: new RegExp(`^${name}$`, 'u') });
}

async function typeText(dialog: Locator, propertyName: string, text: string): Promise<void> {
  await memberProperty(dialog, propertyName).pressSequentially(text);
  await expect(memberProperty(dialog, propertyName)).toHaveValue(text);
  await dialog.page().waitForLoadState('networkidle');
  await expect(memberProperty(dialog, propertyName)).toHaveValue(text);
}

async function slowDownMemberUpdates(page: Page): Promise<void> {
  await page.route(MEMBER_UPDATE_URL, async route => {
    await page.waitForTimeout(SLOW_RESPONSE_MS);
    await route.continue();
  });
}

async function holdRequests(page: Page, url: string, confirmedCount = 0): Promise<() => void> {
  let sendAnswers = () => {};
  const permission = new Promise<void>(resolve => {
    sendAnswers = resolve;
  });
  let answeredCount = 0;
  await page.route(url, async route => {
    await permission;
    answeredCount += 1;
    if (answeredCount <= confirmedCount) {
      await route.continue();
    } else {
      await route.fulfill({ status: 420, json: { message: REJECTION } });
    }
  });
  return sendAnswers;
}

async function dismissRejection(page: Page): Promise<void> {
  await expect(page.getByText(REJECTION)).toBeVisible();
  await page.getByRole('button', { name: 'Ok', exact: true }).click();
  await expect(page.getByText(REJECTION)).toHaveCount(0);
}

async function waitForReferenceIndex(request: APIRequestContext): Promise<void> {
  await expect
    .poll(async () => (await request.get('/Model/GetSchemaItemInfos')).status(), {
      timeout: 30_000,
    })
    .toBe(200);
}

async function changeAndSave(
  request: APIRequestContext,
  schemaItemId: string,
  change: { name: string; value: string },
): Promise<void> {
  for (const [url, data] of [
    ['/PropertyEditor/Update', { schemaItemId, changes: [change] }],
    ['/Tab/PersistChanges', { schemaItemId }],
    ['/Tab/Close', { tabId: `Default_${schemaItemId}` }],
  ] as const) {
    const response = await request.post(url, { data });
    expect(response.ok(), await response.text()).toBeTruthy();
  }
}

async function getCollection(
  request: APIRequestContext,
  schemaItemId: string,
  propertyName: string,
): Promise<{ members: { id: string; name: string }[]; newMembers: { name: string }[] }> {
  const response = await request.post('/PropertyEditor/GetCollection', {
    data: { schemaItemId, propertyName },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}

async function getOfferedNames(
  request: APIRequestContext,
  schemaItemId: string,
  propertyName: string,
): Promise<string[]> {
  const { newMembers } = await getCollection(request, schemaItemId, propertyName);
  return newMembers.map(offered => offered.name);
}

function updateMember(
  request: APIRequestContext,
  data: {
    schemaItemId: string;
    propertyName: string;
    memberId: string;
    changes: { name: string; value: string | null }[];
  },
) {
  return request.post('/PropertyEditor/UpdateCollectionMember', { data });
}

function removeMember(
  request: APIRequestContext,
  data: { schemaItemId: string; propertyName: string; memberId: string },
) {
  return request.post('/PropertyEditor/RemoveCollectionMember', { data });
}

function addMember(
  request: APIRequestContext,
  data: { schemaItemId: string; propertyName: string; newMember: string },
) {
  return request.post('/PropertyEditor/AddCollectionMember', { data });
}
