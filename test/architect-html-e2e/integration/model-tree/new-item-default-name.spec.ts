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

import { expect, test, type Page } from '@playwright/test';
import { activatePackage } from '@support/activatePackage';
import { closeAiPanel } from '@support/aiPanel';
import { menuItem, openContextMenu } from '@support/modelTree';
import { awaitPropertyUpdate, expectModelFileContent, save } from '@support/propertyEditor';
import { resetBackend } from '@support/resetBackend';

const DATA_STRUCTURE = 'AllDataTypes';
const DATA_STRUCTURE_FILE = 'Widgets/DataStructure/Widgets/AllDataTypes.origam';
const CONCAT_ARGUMENTS_ID = '4a7b62b6-a9b1-4c7e-8427-d9d2363daff9';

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

  for (const { type, property, target } of [
    { type: 'Origam.Schema.EntityModel.FunctionCall', property: 'Function', target: 'Length' },
    { type: 'Origam.Schema.EntityModel.EntityColumnReference', property: 'Field', target: 'Text1' },
    { type: 'Origam.Schema.ParameterReference', property: 'Parameter', target: 'parText1' },
    {
      type: 'Origam.Schema.EntityModel.DataConstantReference',
      property: 'DataConstant',
      target: '_wildcard',
    },
  ]) {
    const typeName = type.split('.').pop();
    test(`replaces the default name of a new ${typeName} with the name of the chosen ${property}`, async ({
      page,
      request,
    }) => {
      const response = await request.post('/Tab/CreateNode', {
        data: { nodeId: CONCAT_ARGUMENTS_ID, newTypeName: type },
      });
      expect(response.ok(), await response.text()).toBeTruthy();
      await page.goto('/');
      await closeAiPanel(page);
      await expect(nameInput(page)).toHaveValue(`New${typeName}`);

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
