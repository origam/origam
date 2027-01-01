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

import { expect, test, type Locator, type Page, type Request } from '@support/fixtures';
import { activatePackage } from '@support/activatePackage';
import { openConstants } from '@support/modelTree';
import {
  awaitPropertyUpdate,
  collectServerErrors,
  expectModelFileContent,
  expectNoServerErrors,
  fillProperty,
  fillRejectedProperty,
  save,
} from '@support/propertyEditor';
import { resetBackend } from '@support/resetBackend';
import { setServerCulture } from '@support/setServerCulture';

const PACKAGE = 'Root';

const BOOLEAN_CONSTANT = 'InitialUserCreated';
const BOOLEAN_FILE = 'Root/DataConstant/InitialUserCreated.origam';
const STRING_CONSTANT = 'DefaultMailWorkQueueName';
const STRING_FILE = 'Root/DataConstant/DefaultMailWorkQueueName.origam';
// Its lookup fills the drop down only with a reachable database, the editor has
// to open either way.
const LOOKUP_CONSTANT = 'DimensionType_Sales';
const LOOKUP_GROUPS = ['Dimensions', 'DimensionType'];

const SERVER_CULTURES = ['cs-CZ', 'en-US'];
const DECIMAL_TYPES = ['Currency', 'Float'];

// Longer than an input debounce, a user stops like this in the middle of a value.
const TYPING_PAUSE_MS = 500;

// The Yes/No labels are localized, so options are addressed by position.
const TRUE_OPTION = 0;
const FALSE_OPTION = 1;

test.describe('Data Constant editor (real backend)', () => {
  test.use({ actionTimeout: 10_000, navigationTimeout: 20_000 });

  test.beforeEach(async ({ request }) => {
    await resetBackend(request);
    await activatePackage(request, PACKAGE);
  });

  // Regression: opening any constant returned 500.
  test('opens the editor of a Boolean constant', async ({ page }) => {
    const serverErrors = collectServerErrors(page);

    await openConstants(page);
    await openConstantEditor(page, BOOLEAN_CONSTANT);

    await expectNoServerErrors(page, serverErrors);
  });

  test('opens the editor of a constant bound to a lookup', async ({ page }) => {
    const serverErrors = collectServerErrors(page);

    await openConstants(page);
    for (const group of LOOKUP_GROUPS) {
      await page.getByTestId(`tree-toggle-${group}`).click();
    }
    await openConstantEditor(page, LOOKUP_CONSTANT);

    await expectNoServerErrors(page, serverErrors);
  });

  test('offers a drop down for a Boolean value', async ({ page }) => {
    await openConstants(page);
    await openConstantEditor(page, BOOLEAN_CONSTANT);
    await expect(valueInput(page)).toHaveCount(0);

    const input = valueSelect(page).locator('input');
    await input.click();
    await expect(dropDownOptions(page)).toHaveCount(0);
    await valueSelect(page).getByRole('button', { name: 'Show options' }).click();

    await expect(dropDownOptions(page)).toHaveCount(2);
    await expect(input).toHaveValue(await optionText(page, TRUE_OPTION));
  });

  test('dropdown loading drains pending updates without locking unrelated properties', async ({
    page,
  }) => {
    await openConstants(page);
    await openConstantEditor(page, BOOLEAN_CONSTANT);
    let release!: () => void;
    const pending = new Promise<void>(resolve => {
      release = resolve;
    });
    const events: string[] = [];
    let updates = 0;
    await page.route('**/PropertyEditor/Update', async route => {
      const response = await route.fetch();
      updates++;
      await pending;
      events.push('updated');
      await route.fulfill({ response });
    });
    await page.route('**/DropDown/GetValues', route => {
      events.push('options');
      return route.fulfill({
        json: { values: [{ name: 'String', value: 9 }], error: null },
      });
    });
    try {
      await page.getByTestId('property-input-Name').fill('DropdownSync1');
      await page.getByTestId('property-input-Name').press('Enter');
      await expect.poll(() => updates).toBe(1);
      await page.getByTestId('property-select-DataType-toggle').click();
      await expect(dropDownOptions(page)).toHaveText(['Loading...']);
      await expect(page.getByTestId('property-input-Name')).toBeEditable();
      await page.getByTestId('property-input-Name').fill('DropdownSync2');
      await page.getByTestId('property-input-Name').press('Enter');
      await expect.poll(() => updates).toBe(2);
      await expect(page.getByTestId('property-input-Name')).toBeFocused();
      await expect(page.getByTestId('property-select-DataType-toggle')).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      // Editing another property closes the menu. Reopen the pending dropdown
      // before releasing the updates so the returned options can be inspected.
      await page.getByTestId('property-select-DataType').locator('input').press('ArrowDown');
      await expect(dropDownOptions(page)).toHaveText(['Loading...']);
      expect(events).toEqual([]);
      release();
      await expect.poll(() => events).toEqual(['updated', 'updated', 'options']);
      await expect(dropDownOptions(page).filter({ hasText: /^String$/ })).toBeVisible();
    } finally {
      release();
    }
  });

  test('a model edit invalidates an in-flight list and cancels its pending Tab selection', async ({
    page,
  }) => {
    await openConstants(page);
    await openConstantEditor(page, BOOLEAN_CONSTANT);
    let release!: () => void;
    const pending = new Promise<void>(resolve => {
      release = resolve;
    });
    let requests = 0;
    await page.route('**/DropDown/GetValues', async route => {
      const first = ++requests === 1;
      if (first) await pending;
      await route.fulfill({
        json: {
          values: [{ name: first ? 'Stale String' : 'String', value: 9 }],
          error: null,
        },
      });
    });
    const select = page.getByTestId('property-select-DataType');
    try {
      await select.locator('input').fill('String');
      await expect.poll(() => requests).toBe(1);
      await select.locator('input').press('Tab');
      await fillProperty(page, 'Name', 'DropdownChanged');
      await expect(page.getByTestId('save-button')).toBeEnabled();
      const loaded = page.waitForResponse(response =>
        response.url().includes('/DropDown/GetValues'),
      );
      release();
      await loaded;
      await page.waitForLoadState('networkidle');
      await expect(page.getByTestId('property-select-DataType-toggle')).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      await expect(select.locator('input')).toHaveValue('Boolean');
      expect(requests).toBe(1);
      await page.getByTestId('property-select-DataType-toggle').click();
      await expect(dropDownOptions(page).filter({ hasText: /^String$/ })).toBeVisible();
      await expect(dropDownOptions(page).filter({ hasText: /^Stale String$/ })).toHaveCount(0);
      expect(requests).toBe(2);
    } finally {
      release();
    }
  });

  for (const status of [200, 500]) {
    test(`a dropdown handles a ${status} loading error locally and can be reopened`, async ({
      page,
    }) => {
      await openConstants(page);
      await openConstantEditor(page, BOOLEAN_CONSTANT);
      let requests = 0;
      await page.route('**/DropDown/GetValues', route =>
        route.fulfill({
          status: ++requests === 1 ? status : 200,
          json:
            requests === 1
              ? {
                  values: [],
                  error: 'Options unavailable',
                  message: 'Options unavailable',
                }
              : { values: [{ name: 'String', value: 9 }], error: null },
        }),
      );
      const input = page.getByTestId('property-select-DataType').locator('input');
      await page.getByTestId('property-select-DataType-toggle').click();
      await expect(dropDownOptions(page)).toContainText(['Options unavailable']);
      await expect(input).toHaveValue('Boolean');
      await expect(page.getByRole('button', { name: 'Ok', exact: true })).toHaveCount(0);
      await input.press('Escape');
      await input.press('ArrowDown');
      await expect(dropDownOptions(page).filter({ hasText: /^String$/ })).toBeVisible();
      await expect(dropDownOptions(page).filter({ hasText: /Options unavailable/ })).toHaveCount(0);
      expect(requests).toBe(2);
    });
  }

  test('keyboard filtering and Tab use the fresh response without stealing focus', async ({
    page,
  }) => {
    await openConstants(page);
    await openConstantEditor(page, BOOLEAN_CONSTANT);
    let release!: () => void;
    const pending = new Promise<void>(resolve => {
      release = resolve;
    });
    await page.route('**/DropDown/GetValues', async route => {
      await pending;
      await route.fulfill({
        json: { values: [{ name: 'String', value: 9 }], error: null },
      });
    });
    const input = page.getByTestId('property-select-DataType').locator('input');
    try {
      await input.fill('String');
      await expect(dropDownOptions(page)).toHaveText(['Loading...']);
      await input.press('Tab');
      await expect(input).not.toBeFocused();
      release();
      await expect(input).toHaveValue('String');
      await expect(input).not.toBeFocused();
      await expect(valueInput(page)).toBeVisible();
    } finally {
      release();
    }
  });

  test('Arrow keys and Enter select fresh options while Escape preserves the current value', async ({
    page,
  }) => {
    await openConstants(page);
    await openConstantEditor(page, BOOLEAN_CONSTANT);
    await page.route('**/DropDown/GetValues', route =>
      route.fulfill({
        json: {
          values: [
            { name: 'Boolean', value: 0 },
            { name: 'String', value: 9 },
            { name: 'Integer', value: 8 },
          ],
          error: null,
        },
      }),
    );
    const input = page.getByTestId('property-select-DataType').locator('input');
    await input.press('ArrowDown');
    await expect(dropDownOptions(page)).toHaveText(['Boolean', 'String', 'Integer']);
    await input.press('ArrowDown');
    await input.press('ArrowDown');
    await input.press('ArrowUp');
    await input.press('Enter');
    await expect(input).toHaveValue('String');
    await expect(valueInput(page)).toBeVisible();
    await input.press('ArrowDown');
    await expect(dropDownOptions(page)).toHaveText(['Boolean', 'String', 'Integer']);
    await input.press('ArrowUp');
    await input.press('Escape');
    await expect(input).toHaveValue('String');
    await expect(dropDownOptions(page)).toHaveCount(0);
  });

  test('different dropdowns can load independently and reopening does not duplicate a request', async ({
    page,
  }) => {
    await openConstants(page);
    await openConstantEditor(page, BOOLEAN_CONSTANT);
    let release!: () => void;
    const pending = new Promise<void>(resolve => {
      release = resolve;
    });
    const requested: string[] = [];
    await page.route('**/DropDown/GetValues', async route => {
      const property = route.request().postDataJSON().propertyName;
      requested.push(property);
      if (property === 'DataType') {
        await pending;
        await route.fulfill({
          json: { values: [{ name: 'String', value: 9 }], error: null },
        });
      } else {
        await route.fulfill({
          json: {
            values: [{ name: 'Other value', value: 'Other value' }],
            error: null,
          },
        });
      }
    });
    const input = page.getByTestId('property-select-DataType').locator('input');
    try {
      await input.press('ArrowDown');
      await expect.poll(() => requested).toEqual(['DataType']);
      await input.press('Escape');
      await input.press('ArrowDown');
      await expect(dropDownOptions(page)).toHaveText(['Loading...']);
      expect(requested).toEqual(['DataType']);
      await input.press('Escape');
      await valueSelect(page).locator('input').press('ArrowDown');
      await expect(dropDownOptions(page).filter({ hasText: /^Other value$/ })).toBeVisible();
      expect(requested).toEqual(['DataType', 'Value']);
      const loaded = page.waitForResponse(
        response =>
          response.url().includes('/DropDown/GetValues') &&
          response.request().postDataJSON().propertyName === 'DataType',
      );
      release();
      await loaded;
    } finally {
      release();
    }
  });

  // The drop down works with texts, the model file has to get the typed value.
  test('stores a Boolean value as true or false', async ({ page }) => {
    await openConstants(page);
    await openConstantEditor(page, BOOLEAN_CONSTANT);

    await pickOption(page, valueSelect(page), FALSE_OPTION);
    await save(page);

    await expectModelFileContent(BOOLEAN_FILE, content => content.includes('dc:value="false"'));
  });

  test('offers a text box for a value with no drop down', async ({ page }) => {
    await openConstants(page);
    await openConstantEditor(page, STRING_CONSTANT);

    await expect(valueInput(page)).toHaveValue('MAIL');
    await expect(valueSelect(page)).toHaveCount(0);
  });

  test('stores an edited text value', async ({ page }) => {
    await openConstants(page);
    await openConstantEditor(page, STRING_CONSTANT);

    await fillProperty(page, 'Value', 'E2EQUEUE');
    await save(page);

    await expectModelFileContent(STRING_FILE, content => content.includes('dc:value="E2EQUEUE"'));
  });

  test('stores a cleared value', async ({ page }) => {
    await openConstants(page);
    await openConstantEditor(page, STRING_CONSTANT);

    await fillProperty(page, 'Value', '');
    await save(page);

    await expectModelFileContent(STRING_FILE, content => !content.includes('MAIL'));
  });

  test('switches the value editor when the data type changes', async ({ page }) => {
    await openConstants(page);
    await openConstantEditor(page, STRING_CONSTANT);
    await expect(valueInput(page)).toBeVisible();

    await pickNamedOption(page, page.getByTestId('property-select-DataType'), 'Boolean');

    await expect(valueSelect(page)).toBeVisible();
    await expect(valueInput(page)).toHaveCount(0);
  });

  for (const value of ['0.0000001', '1.50']) {
    test(`shows a Float value ${value} as it was typed`, async ({ page }) => {
      await openStringConstantAs(page, 'Float');

      await fillProperty(page, 'Value', value);

      await expect(valueInput(page)).toHaveValue(value);
    });
  }

  test('rejects a value of a data type with no value', async ({ page }) => {
    await openStringConstantAs(page, 'Long');

    await fillRejectedProperty(page, 'Value', '12');
  });

  test('rejects a UniqueIdentifier value that is not a guid', async ({ page }) => {
    await openStringConstantAs(page, 'UniqueIdentifier');

    await fillRejectedProperty(page, 'Value', 'not-a-guid');
  });

  test('reports a duplicate constant name', async ({ page }) => {
    const serverErrors = collectServerErrors(page);

    await openConstants(page);
    await openConstantEditor(page, STRING_CONSTANT);
    await fillProperty(page, 'Name', BOOLEAN_CONSTANT);

    await expect(page.getByTestId('property-label-Name')).toHaveAttribute(
      'title',
      new RegExp(`already uses the name '${BOOLEAN_CONSTANT}'`),
    );
    await expectNoServerErrors(page, serverErrors);
  });

  // The rule used to throw for every constant, unique names included.
  test('accepts a unique constant name', async ({ page }) => {
    await openConstants(page);
    await openConstantEditor(page, STRING_CONSTANT);
    await fillProperty(page, 'Name', 'E2EUniqueConstant');

    await expect
      .poll(() => page.getByTestId('property-label-Name').getAttribute('title'))
      .toBeNull();
  });

  for (const culture of SERVER_CULTURES) {
    test.describe(`on a ${culture} server`, () => {
      test.beforeEach(async ({ request }) => {
        await setServerCulture(request, culture);
      });

      test.afterEach(async ({ request }) => {
        await setServerCulture(request, null);
      });

      for (const dataType of DECIMAL_TYPES) {
        test(`stores a ${dataType} value typed with a decimal point`, async ({ page }) => {
          await openStringConstantAs(page, dataType);

          await fillProperty(page, 'Value', '1234.5');
          await save(page);

          await expectModelFileContent(STRING_FILE, content =>
            content.includes('dc:value="1234.5"'),
          );
        });

        test(`rejects a ${dataType} value typed with a decimal comma`, async ({ page }) => {
          await openStringConstantAs(page, dataType);

          await fillRejectedProperty(page, 'Value', '12,5');
          await save(page);

          await expectModelFileContent(
            STRING_FILE,
            content => !/dc:value="12[.,]?5"/.test(content),
          );
        });
      }

      test('rejects an Integer value that is not a whole number', async ({ page }) => {
        await openStringConstantAs(page, 'Integer');

        await fillRejectedProperty(page, 'Value', '12,5');
      });

      test('stores a Date value typed as an ISO date', async ({ page }) => {
        await openStringConstantAs(page, 'Date');

        await fillProperty(page, 'Value', '2026-02-01');
        await save(page);

        await expectModelFileContent(STRING_FILE, content =>
          content.includes('dc:value="2026-02-01T00:00:00"'),
        );
      });

      test('rejects a Date value typed in a local format', async ({ page }) => {
        await openStringConstantAs(page, 'Date');

        await fillRejectedProperty(page, 'Value', '01.02.2026');
        await save(page);

        await expectModelFileContent(STRING_FILE, content => !content.includes('dc:value="2026-'));
      });
    });
  }

  // A partially typed value must neither be rejected nor overwrite the typed text.
  test.describe('typed character by character', () => {
    for (const dataType of DECIMAL_TYPES) {
      test(`keeps a ${dataType} value with a decimal point`, async ({ page }) => {
        await openStringConstantAs(page, dataType);

        const rejectedUpdates = await typeProperty(page, 'Value', '1234.5');

        expect(rejectedUpdates).toEqual([]);
        await expect(valueInput(page)).toHaveValue('1234.5');
        await save(page);
        await expectModelFileContent(STRING_FILE, content => content.includes('dc:value="1234.5"'));
      });
    }

    test('keeps a negative Integer value', async ({ page }) => {
      await openStringConstantAs(page, 'Integer');

      const rejectedUpdates = await typeProperty(page, 'Value', '-12');

      expect(rejectedUpdates).toEqual([]);
      await expect(valueInput(page)).toHaveValue('-12');
      await save(page);
      await expectModelFileContent(STRING_FILE, content => content.includes('dc:value="-12"'));
    });

    test('accepts a Date value', async ({ page }) => {
      await openStringConstantAs(page, 'Date');

      const rejectedUpdates = await typeProperty(page, 'Value', '2026-02-01');

      expect(rejectedUpdates).toEqual([]);
      await save(page);
      await expectModelFileContent(STRING_FILE, content =>
        content.includes('dc:value="2026-02-01T00:00:00"'),
      );
    });
  });
});

function valueSelect(page: Page): Locator {
  return page.getByTestId('property-select-Value');
}

function valueInput(page: Page): Locator {
  return page.getByTestId('property-input-Value');
}

async function openConstantEditor(page: Page, nodeText: string): Promise<void> {
  await page.getByTestId(`tree-node-${nodeText}`).dblclick();
  await expect(page.getByTestId(`tab-${nodeText}`)).toBeVisible();
  // The property grid is what used to fail, so wait for a property of the item.
  await expect(page.getByTestId('property-input-Name')).toHaveValue(nodeText);
}

async function openStringConstantAs(page: Page, dataType: string): Promise<void> {
  await openConstants(page);
  await openConstantEditor(page, STRING_CONSTANT);
  await pickNamedOption(page, page.getByTestId('property-select-DataType'), dataType);
  await expect(valueInput(page)).toBeVisible();
}

// Returns the statuses of updates the server rejected while typing.
async function typeProperty(page: Page, propertyName: string, text: string): Promise<number[]> {
  const updates = trackPropertyUpdates(page);
  const input = page.getByTestId(`property-input-${propertyName}`);
  await input.selectText();
  for (const character of text) {
    await page.keyboard.type(character);
    await updates.settle();
  }
  await input.press('Tab');
  await updates.settle();
  return updates.rejected;
}

function trackPropertyUpdates(page: Page) {
  const pending = new Set<Request>();
  const rejected: number[] = [];
  const isUpdate = (request: Request) => request.url().includes('/PropertyEditor/Update');
  const finish = (request: Request) => pending.delete(request);
  page.on('request', request => {
    if (isUpdate(request)) {
      pending.add(request);
    }
  });
  page.on('response', response => {
    if (isUpdate(response.request()) && response.status() >= 400) {
      rejected.push(response.status());
    }
  });
  page.on('requestfinished', finish);
  page.on('requestfailed', finish);
  return {
    rejected,
    settle: async () => {
      await page.waitForTimeout(TYPING_PAUSE_MS);
      await expect.poll(() => pending.size).toBe(0);
    },
  };
}

// The drop down renders into a portal on the body, virtual list spacers carry
// no text.
function dropDownOptions(page: Page): Locator {
  return page.locator('body > ul > li').filter({ hasText: /\S/ });
}

async function optionText(page: Page, index: number): Promise<string> {
  return (await dropDownOptions(page).nth(index).innerText()).trim();
}

async function pickOption(page: Page, select: Locator, index: number): Promise<void> {
  await select.getByRole('button', { name: 'Show options' }).click();
  await dropDownOptions(page).nth(index).click();
  await awaitPropertyUpdate(page, () => select.locator('input').press('Tab'));
}

async function pickNamedOption(page: Page, select: Locator, text: string): Promise<void> {
  await select.getByRole('button', { name: 'Show options' }).click();
  await dropDownOptions(page)
    .filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) })
    .first()
    .click();
  await awaitPropertyUpdate(page, () => select.locator('input').press('Tab'));
}
