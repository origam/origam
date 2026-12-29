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

import { uiActionCriticalSection } from "model/actions/actionSync";
import { flow } from "mobx";
import { getDataTable } from "model/selectors/DataView/getDataTable";
import { getSelectionMember } from "model/selectors/DataView/getSelectionMember";
import { getDataSourceFieldByName } from "model/selectors/DataSources/getDataSourceFieldByName";
import { getFormScreenLifecycle } from "model/selectors/FormScreen/getFormScreenLifecycle";
import { resetInvalidSelection, setSelectedStateRowId, updateSelectionHeader } from "model/actions-tree/selectionCheckboxes";
import { handleError } from "model/actions/handleError";
import { getRowStates } from "model/selectors/RowState/getRowStates";
import { getDataView } from "model/selectors/DataView/getDataView";
import { IDataTable } from "model/entities/types/IDataTable";

export function setAllSelectionStates(ctx: any, selectionState: boolean) {
  const dataView = getDataView(ctx);
  const dataTable = getDataTable(ctx);
  const rowsAtStart = [...dataTable.rows];
  const rowIds = rowsAtStart.map(row => dataTable.getRowId(row));
  return flow(function*() {
    try {
      yield*uiActionCriticalSection.runGenerator(function*() {
        yield getRowStates(ctx).loadValues(rowIds);
        // A refresh or filter may replace the rows while their states are loading.
        if (getDataTable(ctx) !== dataTable || !hasSameRows(dataTable.rows, rowsAtStart)) {
          dataView.checkboxSelection.invalidate();
          return;
        }
        if (!(yield*resetInvalidSelection(ctx))) {
          return;
        }
        // Recovery may flush field-backed selection changes, which legitimately replaces
        // the row objects. Compare IDs only and re-read rows by ID afterwards.
        if (getDataTable(ctx) !== dataTable || !hasSameRowIds(dataTable, rowIds)) {
          dataView.checkboxSelection.invalidate();
          return;
        }
        const selectionMember = getSelectionMember(ctx);
        if (selectionMember) {
          const dataSourceField = getDataSourceFieldByName(ctx, selectionMember);
          if (!dataSourceField) {
            dataView.checkboxSelection.invalidate();
            return;
          }
          for (const rowId of rowIds) {
            dataView.checkboxSelection.trackUpdatedRow(rowId);
            dataTable.setDirtyValue(dataTable.getRowById(rowId)!, selectionMember, selectionState);
          }
          yield*getFormScreenLifecycle(ctx).onFlushData();
          const visibleRowIds = new Set(dataTable.rows.map(row => dataTable.getRowId(row)));
          for (const rowId of rowIds) {
            const row = dataTable.getRowById(rowId);
            if (getDataTable(ctx) !== dataTable || !row
              || dataTable.getDirtyValues(row).has(selectionMember)) {
              dataView.checkboxSelection.invalidate();
              return;
            }
            // A filter applied during the flush has already removed this row from the selection.
            if (!visibleRowIds.has(rowId)) {
              continue;
            }
            const newSelectionState = dataTable.getCellValueByDataSourceField(row, dataSourceField);
            yield*setSelectedStateRowId(ctx)(rowId, newSelectionState);
          }
        } else {
          for (const rowId of rowIds) {
            yield*setSelectedStateRowId(ctx)(rowId, selectionState);
          }
        }
        dataView.checkboxSelection.markUpdateSucceeded();
      });
    } catch (e) {
      dataView.checkboxSelection.invalidate();
      yield*handleError(ctx)(e);
      throw e;
    } finally {
      updateSelectionHeader(ctx);
    }
  })();
}

// Intentionally compares row object references, not row IDs or cell values.
// Row containers store a new copy of a row whenever it is loaded, refreshed or
// substituted (see fixRowIdentifier). A different reference therefore means the row
// was reloaded or changed, even when its ID and values are unchanged. Code that edits
// a loaded row in place must pass it to substituteRecord afterwards, as DataView's
// row reordering does; otherwise this check would not notice the change. Unsaved
// edits live in additionalRowData and do not count as row changes.
function hasSameRows(rows: any[][], expectedRows: any[][]): boolean {
  return rows.length === expectedRows.length
    && rows.every((row, index) => row === expectedRows[index]);
}

function hasSameRowIds(dataTable: IDataTable, expectedRowIds: string[]): boolean {
  return dataTable.rows.length === expectedRowIds.length
    && dataTable.rows.every((row, index) => dataTable.getRowId(row) === expectedRowIds[index]);
}
