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

import { expect, test, type Page } from '@support/fixtures';
import { activatePackage } from '@support/activatePackage';
import {
  awaitMoveTargets,
  awaitMoveVerdicts,
  expectBoxSettled,
  expectModelFile,
  expectMoveSucceeds,
  expectTreeSettled,
  menuItem,
  openConstants,
  openContextMenu,
} from '@support/modelTree';
import { resetBackend } from '@support/resetBackend';

const PACKAGE = 'AutomaticTests';
const CONSTANTS_DIR = 'AutomaticTests/DataConstant';
// A group of constants living in Root, which AutomaticTests references.
const FOREIGN_GROUP = 'Attachments (Root)';
const CONSTANT_GROUP = 'AutomaticTests (AutomaticTests)';

test.describe('Model tree move to dialog (real backend)', () => {
  test.describe.configure({ mode: 'default', timeout: 45_000 });
  test.use({ actionTimeout: 10_000, navigationTimeout: 20_000 });

  test.beforeEach(async ({ request }) => {
    await resetBackend(request);
    await activatePackage(request, PACKAGE);
  });

  test('Move to moves a constant into a group of another package and keeps its package', async ({
    page,
  }) => {
    await openConstants(page);
    await openMoveToDialog(page, 'UngroupedConstant');

    await selectOption(page, 'move-to-target', FOREIGN_GROUP);
    await expectMoveSucceeds(page, () => page.getByTestId('move-to-button-move').click());

    await expect(page.getByTestId('move-to-dialog')).toHaveCount(0);
    await expectTreeSettled(page, 'UngroupedConstant');

    await expectModelFile(`${CONSTANTS_DIR}/Attachments/UngroupedConstant.origam`, true);
    await expectModelFile('Root/DataConstant/Attachments/UngroupedConstant.origam', false);
    await expectModelFile(`${CONSTANTS_DIR}/UngroupedConstant.origam`, false);
  });

  test('Move to gives a constant to another package and takes it back', async ({ page }) => {
    await openConstants(page);
    await openMoveToDialog(page, 'UngroupedConstant');

    await awaitMoveTargets(page, () => selectOption(page, 'move-to-package', 'Root'));
    await selectOption(page, 'move-to-target', 'Attachments');
    await expectMoveSucceeds(page, () => page.getByTestId('move-to-button-move').click());
    await expectTreeSettled(page, 'UngroupedConstant');
    await expectModelFile('Root/DataConstant/Attachments/UngroupedConstant.origam', true);
    await expectModelFile(`${CONSTANTS_DIR}/UngroupedConstant.origam`, false);

    const movedNode = page.getByTestId('tree-node-UngroupedConstant');
    await expect(movedNode.locator('xpath=../..')).toHaveClass(/highlighted/);
    await expectBoxSettled(movedNode);
    await openMoveToDialog(page, 'UngroupedConstant');
    await awaitMoveTargets(page, () => selectOption(page, 'move-to-package', PACKAGE));
    await selectOption(page, 'move-to-target', 'AutomaticTests');
    await expectMoveSucceeds(page, () => page.getByTestId('move-to-button-move').click());
    await expectTreeSettled(page, 'UngroupedConstant');
    await expectModelFile(`${CONSTANTS_DIR}/AutomaticTests/UngroupedConstant.origam`, true);
    await expectModelFile('Root/DataConstant/Attachments/UngroupedConstant.origam', false);
  });

  test('Move to lists only the folders of another package', async ({ page }) => {
    await openConstants(page);
    await openMoveToDialog(page, 'UngroupedConstant');

    await awaitMoveTargets(page, () => selectOption(page, 'move-to-package', 'Root'));
    const input = page.getByTestId('move-to-target').locator('input');
    await input.click();
    await input.fill('Constants');
    await expect(
      dropdownOptions(page).filter({ hasText: 'Compression Algorithm Constants' }),
    ).toHaveCount(1);
    await expect(dropdownOptions(page).filter({ hasText: /^\s*Constants\s*$/ })).toHaveCount(0);
  });

  test('An open editor shows the new package and file right after a move', async ({ page }) => {
    await openConstants(page);
    await page.getByTestId('tree-node-UngroupedConstant').dblclick();
    const infoSection = page.getByRole('button', { name: 'Info', exact: true }).filter({
      visible: true,
    });
    await infoSection.click();
    await expect(infoSection).toHaveAttribute('aria-expanded', 'true');
    await expect(visibleProperty(page, 'PackageName')).toHaveValue(PACKAGE);

    await openMoveToDialog(page, 'UngroupedConstant');
    await awaitMoveTargets(page, () => selectOption(page, 'move-to-package', 'Root'));
    await selectOption(page, 'move-to-target', 'Attachments');
    await expectMoveSucceeds(page, () => page.getByTestId('move-to-button-move').click());

    await expect(visibleProperty(page, 'PackageName')).toHaveValue('Root');
    await expect(visibleProperty(page, 'RelativeFilePath')).toHaveValue(
      filePath('Root/DataConstant/Attachments/UngroupedConstant.origam'),
    );
  });

  test('Move to refuses a package that misses a dependency', async ({ page, request }) => {
    await activatePackage(request, 'Widgets');
    await page.goto('/');
    await page.getByTestId('tree-toggle-Data').click();
    await page.getByTestId('tree-toggle-Entities').click();
    await page.getByTestId('tree-toggle-Widgets').click();
    await openMoveToDialog(page, 'AllDataTypes');

    await awaitMoveTargets(page, () => selectOption(page, 'move-to-package', 'Root'));
    const refusal = page.getByTestId('move-to-package-refusal');
    await expect(refusal).toContainText('"AllDataTypes" cannot be moved to package "Root"');
    expect(await refusal.innerText()).toBe(
      [
        '"AllDataTypes" cannot be moved to package "Root" because it uses items of packages that "Root" does not reference (Attachments):',
        'Virtual Entity "IOrigamAttachments" (Attachments)',
      ].join('\n'),
    );
    await selectOption(page, 'move-to-target', 'Synchronization');
    await expect(page.getByTestId('move-to-button-move')).toBeDisabled();
  });

  test('Move to copies a constant into a group of another package as an item of the active one', async ({
    page,
  }) => {
    await openConstants(page);
    await openMoveToDialog(page, 'UngroupedConstant');

    await selectOption(page, 'move-to-target', FOREIGN_GROUP);
    await expectMoveSucceeds(page, () => page.getByTestId('move-to-button-copy').click());

    await expectModelFile(`${CONSTANTS_DIR}/Attachments/Copy of UngroupedConstant.origam`, true);
    await expectModelFile('Root/DataConstant/Attachments/Copy of UngroupedConstant.origam', false);
    await expectModelFile(`${CONSTANTS_DIR}/UngroupedConstant.origam`, true);
  });

  test('Move to moves a folder with its items into a folder of another package', async ({
    page,
  }) => {
    await openConstants(page);
    await openMoveToDialog(page, 'AutomaticTestsGroup');

    await awaitMoveTargets(page, () => selectOption(page, 'move-to-package', 'Root'));
    await selectOption(page, 'move-to-target', 'Attachments');
    await expect(page.getByTestId('move-to-button-copy')).toBeDisabled();
    await expectMoveSucceeds(page, () => page.getByTestId('move-to-button-move').click());

    await expect(page.getByTestId('move-to-dialog')).toHaveCount(0);
    await expectTreeSettled(page, 'AutomaticTestsGroup');
    await expectModelFile('Root/DataConstant/Attachments/AutomaticTestsGroup/.origamGroup', true);
    await expectModelFile(
      'Root/DataConstant/Attachments/AutomaticTestsGroup/TargetConstant.origam',
      true,
    );
    await expectModelFile(`${CONSTANTS_DIR}/AutomaticTestsGroup/TargetConstant.origam`, false);
  });

  test('Move to moves an item of another package into a folder of its package', async ({
    page,
  }) => {
    await openConstants(page);
    await openMoveToDialog(page, 'InitialUserCreated');

    await expect(page.getByTestId('move-to-button-move')).toBeDisabled();
    await selectOption(page, 'move-to-target', 'Attachments');
    await expectMoveSucceeds(page, () => page.getByTestId('move-to-button-move').click());

    await expect(page.getByTestId('move-to-dialog')).toHaveCount(0);
    await expectTreeSettled(page, 'InitialUserCreated');
    await expectModelFile('Root/DataConstant/Attachments/InitialUserCreated.origam', true);
    await expectModelFile('Root/DataConstant/InitialUserCreated.origam', false);
  });

  test('An item of another package can only be copied into a folder outside its package', async ({
    page,
  }) => {
    await openConstants(page);
    await openMoveToDialog(page, 'InitialUserCreated');

    await selectOption(page, 'move-to-target', CONSTANT_GROUP);
    await expect(page.getByTestId('move-to-button-move')).toBeDisabled();
    await expect(page.getByTestId('move-to-button-copy')).toBeEnabled();
  });

  test('The target list is filtered while typing', async ({ page }) => {
    await openConstants(page);
    await openMoveToDialog(page, 'UngroupedConstant');

    const input = page.getByTestId('move-to-target').locator('input');
    await input.click();
    await input.fill('AutomaticTestsGroup');
    await expect(dropdownOptions(page)).toHaveCount(1);

    await input.fill('nothing matches this');
    await expect(page.locator('body > ul > li', { hasText: 'No matches' })).toBeVisible();
  });

  test('The target list of another package is complete after the first one was scrolled', async ({
    page,
  }) => {
    await openConstants(page);
    await openMoveToDialog(page, 'UngroupedConstant');

    const targetToggle = page
      .getByTestId('move-to-target')
      .getByRole('button', { name: 'Show options' });
    await targetToggle.click();
    const provider = dropdownOptions(page).filter({ hasText: /^\s*Constants\s*$/ });
    await provider.hover();
    await page.mouse.wheel(0, 2000);
    await expect(provider).toHaveCount(0);
    await page.keyboard.press('Escape');

    await awaitMoveTargets(page, () => selectOption(page, 'move-to-package', 'Chat'));
    await targetToggle.click();
    await expect(dropdownOptions(page).filter({ hasText: /^\s*Chat\s*$/ })).toBeVisible();
  });

  test('Move to leaves a pending cut alone', async ({ page }) => {
    await openConstants(page);

    const constant = page.getByTestId('tree-node-UngroupedConstant');
    await constant.click();
    await awaitMoveVerdicts(page, () => page.keyboard.press('Control+x'));
    await expect(constant).toHaveClass(/cutNode/);

    await openMoveToDialog(page, 'InitialUserCreated');
    await page.getByTestId('move-to-button-cancel').click();
    await expect(page.getByTestId('move-to-dialog')).toHaveCount(0);

    await expect(constant).toHaveClass(/cutNode/);
    await openContextMenu(page, 'AutomaticTests');
    await expect(menuItem(page, 'AutomaticTests', 'tree-menu-paste')).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  test('Escape closes the dialog', async ({ page }) => {
    await openConstants(page);
    await openMoveToDialog(page, 'UngroupedConstant');

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('move-to-dialog')).toHaveCount(0);
  });
});

async function openMoveToDialog(page: Page, nodeText: string): Promise<void> {
  await openContextMenu(page, nodeText);
  await awaitMoveTargets(page, () => menuItem(page, nodeText, 'tree-menu-move-to').click());
  await expect(page.getByTestId('move-to-dialog')).toBeVisible();
}

// The dropdown renders into a portal on the body.
function dropdownOptions(page: Page) {
  return page.locator('body > ul > li').filter({ hasText: /\S/ });
}

async function selectOption(page: Page, testId: string, optionText: string): Promise<void> {
  const input = page.getByTestId(testId).locator('input');
  await input.click();
  await input.fill(optionText);
  // Nested options are indented.
  const exactText = new RegExp(`^\\s*${escapeRegExp(optionText)}\\s*$`);
  await dropdownOptions(page).filter({ hasText: exactText }).first().click();
  await expect(input).toHaveValue(exactText);
}

function visibleProperty(page: Page, propertyName: string) {
  return page.getByTestId(`property-input-${propertyName}`).filter({ visible: true });
}

function filePath(relativePath: string): RegExp {
  return new RegExp(`^${escapeRegExp(relativePath).split('/').join('[\\\\/]')}$`);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
