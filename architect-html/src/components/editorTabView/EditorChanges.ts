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
  private updateTail: Promise<unknown> = Promise.resolve();
  private loads = new Set<Promise<unknown>>();
  private disposed = false;

  constructor(private flushUnsent?: () => Promise<void>) {}

  get isDirty() {
    return this.edits.size > 0 || this.updateCount > 0;
  }

  @action
  register(key: object, edit: PendingEditorEdit) {
    if (!this.disposed) this.edits.set(key, edit);
  }

  @action
  remove(key: object) {
    this.edits.delete(key);
  }

  runUpdate<T>(operation: () => Promise<T>): Promise<T> {
    runInAction(() => this.updateCount++);
    const request = this.updateTail.catch(() => {}).then(operation);
    this.updateTail = request;
    void request.catch(() => {});
    return request.finally(() => runInAction(() => this.updateCount--));
  }

  async waitForUpdates(): Promise<void> {
    for (;;) {
      const current = this.updateTail;
      await current;
      if (current === this.updateTail) return;
    }
  }

  load<T>(operation: () => Promise<T>, owner?: object): Promise<T> {
    const previousEdits = [...this.edits].filter(([key]) => key !== owner).map(([, edit]) => edit);
    const request = (async () => {
      await Promise.all(previousEdits.map(edit => edit.commit()));
      await this.flushUnsent?.();
      await this.waitForUpdates();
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
    runInAction(() => this.edits.clear());
    await Promise.allSettled([...this.loads, this.updateTail]);
  }
}

export const EditorChangesContext = createContext<EditorChanges | undefined>(undefined);
