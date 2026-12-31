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

import { expect, test } from '@support/fixtures';
import { closeAiPanel } from '@support/aiPanel';
import { resetBackend } from '@support/resetBackend';

test.describe('Entity Relationship creation (real backend)', () => {
  test.beforeEach(async ({ request }) => {
    await resetBackend(request);
  });

  test('Entity Relationship creation with incremental search', async ({ page }) => {
    await page.goto('/');
    await closeAiPanel(page);

    await page.getByTestId('tree-toggle-Data').click();
    await page.getByTestId('tree-toggle-Entities').click();
    await page.getByTestId('tree-toggle-Dimensions').click();
    await page.getByTestId('tree-node-IDimension').click({ button: 'right' });
    await page.getByTestId('tree-menu-new').getByText('New').click();
    await page.getByText('Relationship').click();

    await page.getByRole('textbox').nth(2).click();
    await page.getByRole('textbox').nth(2).fill('Test');
    await page.getByRole('textbox').nth(2).press('Enter');
    const target = page.getByRole('textbox').nth(4);
    let releaseOptions!: () => void;
    const optionsReleased = new Promise<void>(resolve => {
      releaseOptions = resolve;
    });
    await page.route('**/DropDown/GetValues', async route => {
      await optionsReleased;
      await route.continue();
    });
    try {
      const optionsRequested = page.waitForRequest('**/DropDown/GetValues');
      await target.fill('Att');
      await optionsRequested;
      // Moving on before the response must still select the matching fresh option.
      await target.press('Tab');
      await expect(target).not.toBeFocused();
    } finally {
      releaseOptions();
    }

    await expect(target).toHaveValue('Attachment');
    await expect(target).not.toBeFocused();

    await page.getByTestId('save-button').click();
    await expect(page.getByTestId('save-button-disabled')).toBeVisible();

    const relationshipsGroups = page.getByTestId('tree-toggle-Relationships');
    await expect(relationshipsGroups).toHaveCount(1);
    await page.getByTestId('tree-toggle-IDimension').click();
    await expect(relationshipsGroups).toHaveCount(0);

    await page.getByTestId('tree-toggle-DimensionEntity').click();
    await relationshipsGroups.click();
    await page.getByTestId('tree-node-SourceDimensionEntityRelation').dblclick();
    await expect(page.getByTestId('tab-SourceDimensionEntityRelation')).toBeVisible();
  });
});
