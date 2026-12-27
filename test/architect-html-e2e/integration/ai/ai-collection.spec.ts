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
import {
  clearAiScript,
  deleteChatThreads,
  setAiScript,
  type AiScriptToolCall,
} from '@support/aiScript';
import { readModelFile, resetBackend } from '@support/resetBackend';

test.describe.configure({ mode: 'serial' });

const ENTITY = { id: '7a2338f2-7290-4cec-b0ad-2c0ee6386885', name: 'AllDataTypes' };
const ENTITY_FILE = 'Widgets/DataEntity/Widgets/AllDataTypes.origam';
const REMOVED_ANCESTOR = 'IOrigamAttachments';
const REMAINING_ANCESTOR = 'IOrigamEntity2';
const ADDED_ANCESTOR = { id: 'ec35502c-17c8-45b6-bac7-cc0730471f6b', name: 'IActive' };
const ANCESTORS = { schemaItemId: ENTITY.id, propertyName: 'Ancestors' };
const SCRIPTED_ANSWER = 'The scripted model is done with the ancestors.';

const OPEN_ENTITY = { name: 'Tab-PostTabOpen', arguments: { schemaItemId: ENTITY.id } };
const READ_ANCESTORS = {
  name: 'PropertyEditor-PostPropertyeditorGetcollection',
  arguments: ANCESTORS,
};
const SAVE_ENTITY = {
  name: 'Tab-PostTabPersistchanges',
  arguments: { schemaItemId: ENTITY.id },
};

async function readAncestorId(request: APIRequestContext, name: string): Promise<string> {
  const response = await request.post('/PropertyEditor/GetCollection', { data: ANCESTORS });
  expect(response.ok(), await response.text()).toBe(true);
  const { members }: { members: { id: string; name: string }[] } = await response.json();
  return members.find(member => member.name === name)!.id;
}

async function runScriptedAgent(
  page: Page,
  request: APIRequestContext,
  toolCalls: AiScriptToolCall[],
): Promise<Locator> {
  await setAiScript(request, {
    steps: [...toolCalls.map(toolCall => ({ toolCalls: [toolCall] })), { text: SCRIPTED_ANSWER }],
  });
  await page.getByTestId('ai-input').fill('Look after the ancestors.');
  await page.getByTestId('ai-send').click();
  const answer = page.getByTestId('ai-message').filter({ hasText: SCRIPTED_ANSWER });
  await expect(answer).toBeVisible();
  await expect(page.getByTestId('ai-send')).toBeVisible();
  return answer;
}

test.describe('AI changes a collection', () => {
  test.beforeEach(async ({ request }) => {
    await resetBackend(request);
    await activatePackage(request, 'Widgets');
    await deleteChatThreads(request);
  });

  test.afterEach(async ({ request }) => {
    await clearAiScript(request);
  });

  test('saves an added ancestor and links the entity', async ({ page, request }) => {
    await page.goto('/');
    const answer = await runScriptedAgent(page, request, [
      READ_ANCESTORS,
      {
        name: 'PropertyEditor-PostPropertyeditorAddcollectionmember',
        arguments: { ...ANCESTORS, newMember: ADDED_ANCESTOR.id },
      },
      SAVE_ENTITY,
    ]);

    await answer.getByRole('button', { name: ENTITY.name }).click();
    await expect(page.getByTestId('property-input-Ancestors')).toHaveValue(
      new RegExp(ADDED_ANCESTOR.name, 'u'),
    );
    expect(readModelFile(ENTITY_FILE)).toContain(ADDED_ANCESTOR.id);
  });

  test('does not report the entity as deleted when an ancestor is removed', async ({
    page,
    request,
  }) => {
    const memberId = await readAncestorId(request, REMOVED_ANCESTOR);
    await page.goto('/');
    await expect(page.getByTestId('property-input-Ancestors')).toHaveValue(
      new RegExp(REMOVED_ANCESTOR, 'u'),
    );
    const answer = await runScriptedAgent(page, request, [
      {
        name: 'PropertyEditor-PostPropertyeditorRemovecollectionmember',
        arguments: { ...ANCESTORS, memberId },
      },
      SAVE_ENTITY,
    ]);

    await expect(answer.getByRole('button', { name: ENTITY.name })).toBeEnabled();
    await expect(page.getByTestId('property-input-Ancestors')).toHaveValue(REMAINING_ANCESTOR);
    expect(readModelFile(ENTITY_FILE)).not.toContain(memberId);
  });

  test('does not report an entity that was only read', async ({ page, request }) => {
    await page.goto('/');
    const answer = await runScriptedAgent(page, request, [OPEN_ENTITY, READ_ANCESTORS]);

    await expect(answer.getByText('Called functions:')).toBeVisible();
    await expect(answer.getByRole('button', { name: ENTITY.name })).toHaveCount(0);
  });
});
