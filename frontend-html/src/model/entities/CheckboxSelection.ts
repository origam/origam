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

import { action, makeObservable, observable } from "mobx";

// Rows checked in a data view's selection checkbox column, which MultipleCheckboxes
// actions execute on. Not to be confused with the data view's current row.
export class CheckboxSelection {
  constructor() {
    makeObservable(this);
  }

  @observable selectedIds: Set<string> = new Set();

  @observable isSelectAllChecked = false;

  // Failed or cancelled checkbox updates must not execute the previous selection.
  @observable isValid = true;

  // Rows changed by checkbox updates since the selection was last valid. Recovery
  // resets these rows before the user's next choice is applied.
  readonly recoveryRowIds: Set<string> = new Set();

  @action.bound
  markUpdateSucceeded() {
    this.isValid = true;
    this.recoveryRowIds.clear();
  }
}
