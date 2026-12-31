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
import { plantBrokenGroupReference } from '@support/modelDefects';
import { openConstants } from '@support/modelTree';
import { reloadBackend, resetBackend } from '@support/resetBackend';

// One of the tests damages the model files on disk, so they must not overlap.
test.describe.configure({ mode: 'serial' });

test.describe('Search virtual entity test', () => {
  test.beforeEach(async ({ request }) => {
    await resetBackend(request);
  });

  test('Database Entity creation', async ({ page }) => {
    await page.goto('/');

    await page.getByTestId('topbar-search-input').click();
    await page.getByTestId('topbar-search-input').fill('Iactive');
    await expect(page.locator('tbody')).toContainText('IActive');
    await page.getByRole('cell', { name: 'Virtual Entity' }).first().click();
    await expect(page.locator('tbody')).toContainText('Virtual Entity');
  });

  test('closing search results activates the last remaining editor', async ({ page, request }) => {
    await activatePackage(request, 'Root');
    await openConstants(page);

    await page.getByTestId('tree-node-DefaultMailWorkQueueName').dblclick();
    await expect(
      page.getByText('Data Constant: DefaultMailWorkQueueName', {
        exact: true,
      }),
    ).toBeVisible();
    await page.getByTestId('tree-node-DefaultNotificationTemplate').dblclick();
    const lastEditorHeader = page.getByText('Data Constant: DefaultNotificationTemplate', {
      exact: true,
    });
    await expect(lastEditorHeader).toBeVisible();

    await page.getByTestId('topbar-search-input').fill('IActive');
    const searchTab = page.getByTestId('tab-Search: IActive');
    await expect(searchTab).toHaveClass(/activeTab/);
    await expect(lastEditorHeader).toBeHidden();

    await page.getByTestId('tab-close-Search: IActive').click();

    await expect(searchTab).toHaveCount(0);
    await expect(page.getByTestId('tab-DefaultNotificationTemplate')).toHaveClass(/activeTab/);
    await expect(lastEditorHeader).toBeVisible();
  });

  test('finds items whose group is missing', async ({ request }) => {
    plantBrokenGroupReference();
    await reloadBackend(request, 'Widgets');

    const response = await request.get('/Search/SearchSchemaByAllFields', {
      params: { query: 'ArrayTest' },
    });
    expect(response.ok()).toBeTruthy();

    const results = await response.json();
    expect(
      results.some((result: { foundIn: string }) => result.foundIn.includes('ArrayTest')),
    ).toBe(true);
  });
});
