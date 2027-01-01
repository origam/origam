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
import { activatePackage } from '@support/activatePackage';
import { closeAiPanel } from '@support/aiPanel';
import { resetBackend } from '@support/resetBackend';

const TRANSFORMATION = 'SD_Empty';
const STRUCTURE = 'Dimension1';

test.describe('Open referenced item from the XSLT settings (real backend)', () => {
  test.use({ actionTimeout: 10_000, navigationTimeout: 20_000 });

  test.beforeEach(async ({ request }) => {
    await resetBackend(request);
    await activatePackage(request, 'Root');
  });

  test('Open button reveals the source structure in a tab and in the tree', async ({ page }) => {
    await page.goto('/');
    await closeAiPanel(page);
    await page.getByTestId('tree-toggle-Business Logic').click();
    await page.getByTestId('tree-toggle-Transformations').click();
    await page.getByTestId(`tree-node-${TRANSFORMATION}`).dblclick();
    await expect(page.getByTestId(`tab-${TRANSFORMATION}`)).toBeVisible();

    await page
      .getByText('Settings', { exact: true })
      .and(page.locator(':not([data-test-id="topbar-settings"] *)'))
      .click();
    const openButton = page.getByTestId('xslt-settings-open-source-structure');
    await expect(openButton).toHaveCount(0);

    const optionsLoaded = page.waitForResponse(
      response => response.url().includes('/DropDown/GetValues') && response.ok(),
    );
    await page.getByTestId('xslt-source-structure-toggle').click();
    await optionsLoaded;
    await page.getByTestId('xslt-source-structure').locator('input').fill(STRUCTURE);
    await page
      .locator('body > ul > li')
      .filter({ hasText: new RegExp(`^${STRUCTURE}$`) })
      .click();
    await openButton.click();

    await expect(page.getByTestId(`tab-${STRUCTURE}`)).toHaveClass(/activeTab/);
    const targetNode = page.getByTestId(`tree-node-${STRUCTURE}`);
    await expect(targetNode.locator('xpath=../..')).toHaveClass(/highlighted/);
    await expect(targetNode).toBeInViewport();
  });
});
