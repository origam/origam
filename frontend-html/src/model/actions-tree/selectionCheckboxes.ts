/*
Copyright 2005 - 2021 Advantage Solutions, s. r. o.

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

import { getDataView } from "model/selectors/DataView/getDataView";
import { getDataTable } from "model/selectors/DataView/getDataTable";
import { getSelectionMember } from "model/selectors/DataView/getSelectionMember";
import { getDataSourceFieldByName } from "model/selectors/DataSources/getDataSourceFieldByName";
import { getFormScreenLifecycle } from "model/selectors/FormScreen/getFormScreenLifecycle";
import { getTablePanelView } from "model/selectors/TablePanelView/getTablePanelView";
import { askYesNoQuestion } from "gui/Components/Dialog/DialogUtils";
import { getOpenedScreen } from "model/selectors/getOpenedScreen";
import { T } from "utils/translation";

export function hasSelectedRowId(ctx: any, id: string) {
  return getDataView(ctx).hasSelectedRowId(id);
}

export function setSelectedStateRowId(ctx: any) {
  return function*toggleSelectedId(id: string, newState: boolean) {
    const dataView = getDataView(ctx);
    dataView.checkboxSelection.recoveryRowIds.add(id);
    dataView.setSelectedState(id, newState);
  }
}


// Keep validity false until the failed operation's affected rows have been reset
// and the caller successfully applies the user's new choice.
export function* resetInvalidSelection(ctx: any): Generator<any, boolean, any> {
  const dataView = getDataView(ctx);
  if (dataView.checkboxSelection.isValid) {
    return true;
  }

  getTablePanelView(ctx)?.resetSelectionRange();
  const dataTable = getDataTable(ctx);
  let rowIds = Array.from(dataView.checkboxSelection.recoveryRowIds);
  const selectionMember = getSelectionMember(ctx);
  if (selectionMember && rowIds.length > 0) {
    const field = getDataSourceFieldByName(ctx, selectionMember);
    if (!field) {
      return false;
    }
    const missingIds = rowIds.filter(id => !dataTable.getRowById(id));
    if (missingIds.length > 0) {
      const discard = yield askYesNoQuestion(
        ctx,
        getOpenedScreen(ctx).tabTitle,
        T(
          "Records affected by the failed selection update are no longer available (count: {0}). Discard all pending local edits for those records and remove them from the selection? Changes already sent to the server will not be reverted.",
          "selection_recovery_discard_missing_records",
          missingIds.length
        )
      );
      if (!discard || getDataTable(ctx) !== dataTable) {
        return false;
      }
      for (const id of missingIds) {
        // A row may have reappeared while the question was open. Recover it normally.
        if (dataTable.getRowById(id)) {
          continue;
        }
        // This also removes pending form edits, but only after explicit confirmation.
        dataTable.additionalRowData.delete(id);
        dataView.checkboxSelection.selectedIds.delete(id);
        dataView.checkboxSelection.recoveryRowIds.delete(id);
      }
      rowIds = Array.from(dataView.checkboxSelection.recoveryRowIds);
    }
    if (rowIds.length > 0) {
      // Resolve hidden affected rows by ID, rather than resetting all loaded rows.
      const rows = rowIds.map(id => dataTable.getRowById(id));
      if (rows.some(row => !row)) {
        return false;
      }
      for (const row of rows) {
        dataTable.deleteAdditionalCellData(row!, selectionMember);
        dataTable.setDirtyValue(row!, selectionMember, false);
      }
      yield*getFormScreenLifecycle(ctx).onFlushData();
      if (getDataTable(ctx) !== dataTable) {
        return false;
      }
      for (const id of rowIds) {
        const row = dataTable.getRowById(id);
        if (!row || dataTable.getDirtyValues(row).has(selectionMember)
          || dataTable.getCellValueByDataSourceField(row, field)) {
          return false;
        }
      }
    }
  }
  for (const id of rowIds) {
    dataView.checkboxSelection.selectedIds.delete(id);
  }
  dataView.checkboxSelection.recoveryRowIds.clear();
  dataView.checkboxSelection.isSelectAllChecked = false;
  return true;
}

// Cleanup must not replace the original failure with an error reading checkbox state.
export function updateSelectionHeader(ctx: any): void {
  const dataView = getDataView(ctx);
  dataView.checkboxSelection.isSelectAllChecked = false;
  if (!dataView.checkboxSelection.isValid) {
    return;
  }
  try {
    const table = dataView.dataTable;
    dataView.checkboxSelection.isSelectAllChecked = table.rows.length > 0
      && table.rows.every(row => dataView.isSelected(table.getRowId(row)));
  } catch {
    dataView.checkboxSelection.isValid = false;
  }
}
