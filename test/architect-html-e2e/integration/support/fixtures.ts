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

import { test as base, type Response } from '@playwright/test';

export * from '@playwright/test';

// Model and editor tests decline optional database updates. Tests of the
// confirmation itself opt out and choose their own response.
export const test = base.extend<{ autoDismissPackageUpdates: boolean }>({
  autoDismissPackageUpdates: [true, { option: true }],
  page: async ({ page, autoDismissPackageUpdates }, use) => {
    const pendingResponses: Promise<void>[] = [];
    const errors: unknown[] = [];
    const onResponse = (response: Response) => {
      if (!response.ok() || new URL(response.url()).pathname !== '/Package/CheckVersion') {
        return;
      }
      const task = (async () => {
        const updates: unknown = await response.json();
        if (!Array.isArray(updates) || updates.length === 0) {
          return;
        }
        const updateDialog = page.locator('#modal-window-portal').filter({
          has: page.getByText('Update Database', { exact: true }),
        });
        await updateDialog
          .getByRole('button', { name: 'No', exact: true })
          .click({ timeout: 10_000 });
      })().catch(error => {
        if (!page.isClosed()) {
          errors.push(error);
        }
      });
      pendingResponses.push(task);
    };
    if (autoDismissPackageUpdates) {
      // A response listener also handles callers waiting for SetActive, where
      // no further locator action would trigger a locator-based overlay handler.
      page.on('response', onResponse);
    }
    try {
      await use(page);
    } finally {
      page.off('response', onResponse);
      await Promise.all(pendingResponses);
      if (errors.length > 0) {
        throw errors[0];
      }
    }
  },
});
