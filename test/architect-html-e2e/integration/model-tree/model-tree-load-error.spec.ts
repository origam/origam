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
import { awaitMoveVerdicts, openConstants } from '@support/modelTree';
import { resetBackend } from '@support/resetBackend';

const CHILDREN_URL = '**/Model/GetChildren*';
const VERDICTS_URL = '**/Model/GetMoveVerdicts';
const ERROR_MESSAGE = 'The folder is broken.';

test.describe('Model tree load error (real backend)', () => {
  test.describe.configure({ mode: 'default', timeout: 45_000 });
  test.use({ actionTimeout: 10_000, navigationTimeout: 20_000 });

  test.beforeEach(async ({ request }) => {
    await resetBackend(request);
    await activatePackage(request, 'AutomaticTests');
  });

  test('A folder that cannot be loaded closes again and opens later', async ({ page }) => {
    await openConstants(page);
    const folder = page.getByTestId('tree-toggle-AutomaticTests');
    await expect(folder).toHaveText('▶');

    let requestCount = 0;
    await page.route(CHILDREN_URL, async route => {
      requestCount += 1;
      await route.fulfill({ status: 420, json: { message: ERROR_MESSAGE } });
    });
    await folder.click();
    await expect(page.getByText(ERROR_MESSAGE)).toBeVisible();
    await page.getByRole('button', { name: 'Ok', exact: true }).click();

    await expect(page.getByText(ERROR_MESSAGE)).toHaveCount(0);
    await expect(folder).toHaveText('▶');
    expect(requestCount).toBe(1);

    await page.unroute(CHILDREN_URL);
    await folder.click();
    await expect(page.getByTestId('tree-node-GroupedConstant')).toBeVisible();
  });

  test('A copy whose targets cannot be checked reports the error once', async ({ page }) => {
    await openConstants(page);
    await page.getByTestId('tree-toggle-AutomaticTests').click();
    await page.getByTestId('tree-node-GroupedConstant').click();

    let requestCount = 0;
    await page.route(VERDICTS_URL, async route => {
      requestCount += 1;
      await route.fulfill({ status: 420, json: { message: ERROR_MESSAGE } });
    });
    await awaitMoveVerdicts(page, () => page.keyboard.press('Control+c'));
    await page.getByRole('button', { name: 'Ok', exact: true }).click();
    await expect(page.getByText(ERROR_MESSAGE)).toHaveCount(0);
    expect(requestCount).toBe(1);

    await page.unroute(VERDICTS_URL);
    await page.getByTestId('tree-node-GroupedConstant').click();
    await awaitMoveVerdicts(page, () => page.keyboard.press('Control+c'));
  });
});
