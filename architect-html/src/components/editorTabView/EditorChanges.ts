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

import { action, observable, runInAction } from 'mobx';
import { createContext } from 'react';

export interface PendingEditorEdit {
  commit(): Promise<void>;
  cancel(): void;
}

// Owns work that must outlive a control while its tab is being saved or closed.
export class EditorChanges {
  @observable.shallow private accessor edits = new Map<object, PendingEditorEdit>();
  @observable private accessor updateCount = 0;
  private updateTail: Promise<void> = Promise.resolve();
  @observable.shallow private accessor failedUpdates = new Map<object, () => Promise<unknown>>();
  private latestUpdates = new Map<object, () => Promise<unknown>>();
  private loads = new Set<Promise<unknown>>();
  private disposed = false;

  constructor(private flushUnsent?: () => Promise<void>) {}

  get isDirty() {
    return this.edits.size > 0 || this.updateCount > 0 || this.failedUpdates.size > 0;
  }

  @action
  register(key: object, edit: PendingEditorEdit) {
    if (!this.disposed) this.edits.set(key, edit);
  }

  @action
  remove(key: object) {
    this.edits.delete(key);
  }

  runUpdate<T>(operation: () => Promise<T>, owner: object = {}): Promise<T> {
    this.latestUpdates.set(owner, operation);
    runInAction(() => this.failedUpdates.delete(owner));
    return this.enqueueUpdate(operation, owner);
  }

  private enqueueUpdate<T>(operation: () => Promise<T>, owner: object): Promise<T> {
    runInAction(() => this.updateCount++);
    const request = this.updateTail.then(async () => {
      try {
        const result = await operation();
        runInAction(() => {
          if (this.failedUpdates.get(owner) === operation) this.failedUpdates.delete(owner);
        });
        if (this.latestUpdates.get(owner) === operation) this.latestUpdates.delete(owner);
        return result;
      } catch (error) {
        if (!this.disposed && this.latestUpdates.get(owner) === operation) {
          runInAction(() => this.failedUpdates.set(owner, operation));
        }
        throw error;
      }
    });
    // Keep the caller's rejection, but leave the queue usable for recovery and later edits.
    this.updateTail = request.then(
      () => {},
      () => {},
    );
    return request.finally(() => runInAction(() => this.updateCount--));
  }

  async waitForUpdates(retryFailed = true): Promise<void> {
    for (;;) {
      const current = this.updateTail;
      await current;
      if (current !== this.updateTail) continue;
      if (!retryFailed || this.disposed || this.failedUpdates.size === 0) return;
      for (const [owner, operation] of [...this.failedUpdates]) {
        if (this.failedUpdates.get(owner) === operation) await this.enqueueUpdate(operation, owner);
      }
    }
  }

  load<T>(operation: () => Promise<T>, owner?: object): Promise<T> {
    const edits = [...this.edits];
    const ownerIndex = edits.findIndex(([key]) => key === owner);
    // Retrying a load must not wait on newer edits that already depend on this one.
    const previousEdits = (ownerIndex < 0 ? edits : edits.slice(0, ownerIndex)).map(
      ([, edit]) => edit,
    );
    const request = (async () => {
      try {
        await Promise.all(previousEdits.map(edit => edit.commit()));
        await this.flushUnsent?.();
        await this.waitForUpdates();
      } catch {
        // Keep failed edits dirty, but allow options to load so the user can correct them.
        // Saving still requires every update to succeed.
        await this.waitForUpdates(false);
      }
      return await operation();
    })();
    this.loads.add(request);
    void request.finally(() => this.loads.delete(request)).catch(() => {});
    return request;
  }

  async flush(): Promise<void> {
    while (this.edits.size > 0) {
      await Promise.all([...this.edits.values()].map(edit => edit.commit()));
    }
    await this.flushUnsent?.();
    await this.waitForUpdates();
  }

  async discard(): Promise<void> {
    this.disposed = true;
    for (const edit of this.edits.values()) edit.cancel();
    runInAction(() => {
      this.edits.clear();
      this.failedUpdates.clear();
    });
    this.latestUpdates.clear();
    await Promise.allSettled([...this.loads, this.updateTail]);
  }
}

export const EditorChangesContext = createContext<EditorChanges | undefined>(undefined);
