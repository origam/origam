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

import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { activatePackage } from '@support/activatePackage';
import { closeAiPanel } from '@support/aiPanel';
import { awaitPropertyUpdate, fillProperty, save } from '@support/propertyEditor';
import { resetBackend } from '@support/resetBackend';

const ENTITY = { id: '7a2338f2-7290-4cec-b0ad-2c0ee6386885', name: 'AllDataTypes' };
const SAVED_CAPTION = 'sdf';
const SERVICE_TASK = {
  id: 'cc572760-4efb-4ff2-a4df-0e918ddd2cc4',
  name: '0200_Transform_AllDataTypes',
};
const STATE = { id: 'b137d4bb-e88e-4d8a-a75f-99fad333e5d0', name: 'Error' };

test.describe('Mark of unsaved changes (real backend)', () => {
  test.use({ actionTimeout: 10_000, navigationTimeout: 20_000 });

  test.beforeEach(async ({ request }) => {
    await resetBackend(request);
    await activatePackage(request, 'Widgets');
  });

  test('is shown only while a property differs from the saved one', async ({ page, request }) => {
    await openEditor(page, request, ENTITY);

    await fillProperty(page, 'Caption', 'Changed caption');
    await expect(unsavedMark(page, ENTITY)).toBeVisible();
    await fillProperty(page, 'Caption', SAVED_CAPTION);
    await expectNothingToSave(page, ENTITY);

    await fillProperty(page, 'Caption', 'Changed caption');
    await save(page);
    await expectNothingToSave(page, ENTITY);
    await fillProperty(page, 'Caption', SAVED_CAPTION);
    await expect(unsavedMark(page, ENTITY)).toBeVisible();
  });

  test('stays when a method is chosen back with new parameters', async ({ page, request }) => {
    await openEditor(page, request, SERVICE_TASK);

    await chooseOption(page, 'ServiceMethod', 'TransformData');
    await chooseOption(page, 'ServiceMethod', 'Transform');
    await expect(unsavedMark(page, SERVICE_TASK)).toBeVisible();
  });

  test('is shown for a setting that is saved outside the model', async ({ page, request }) => {
    await openEditor(page, request, SERVICE_TASK);

    await chooseOption(page, 'TraceLevel', 'Yes');
    await expect(unsavedMark(page, SERVICE_TASK)).toBeVisible();
    await chooseOption(page, 'TraceLevel', 'InheritFromParent');
    await expectNothingToSave(page, SERVICE_TASK);
  });

  test('is shown when a value cannot be read after the change', async ({ page, request }) => {
    await openEditor(page, request, STATE);

    await chooseOption(page, 'Type', 'Group');
    await expect(unsavedMark(page, STATE)).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('property-input-Value')).toHaveValue(/Default substate not set/u);
    await expect(unsavedMark(page, STATE)).toBeVisible();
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

async function chooseOption(page: Page, propertyName: string, option: string): Promise<void> {
  await page.getByTestId(`property-select-${propertyName}`).locator('input').click();
  await awaitPropertyUpdate(page, () =>
    page.locator('body > ul > li').getByText(option, { exact: true }).click(),
  );
}

function unsavedMark(page: Page, item: { name: string }): Locator {
  return page.getByTestId(`tab-dirty-${item.name}`);
}

async function expectNothingToSave(page: Page, item: { name: string }): Promise<void> {
  await expect(unsavedMark(page, item)).toHaveCount(0);
  await expect(page.getByTestId('save-button-disabled')).toBeVisible();
}
