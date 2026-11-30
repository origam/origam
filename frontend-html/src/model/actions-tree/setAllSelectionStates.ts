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

import { crs_fieldBlur_ActionClick } from "model/actions/actionSync";
import { flow } from "mobx";
import { getDataTable } from "model/selectors/DataView/getDataTable";
import { getSelectionMember } from "model/selectors/DataView/getSelectionMember";
import { getDataSourceFieldByName } from "model/selectors/DataSources/getDataSourceFieldByName";
import { getFormScreenLifecycle } from "model/selectors/FormScreen/getFormScreenLifecycle";
import { resetInvalidSelection, setSelectedStateRowId } from "model/actions-tree/selectionCheckboxes";
import { handleError } from "model/actions/handleError";
import { getRowStates } from "model/selectors/RowState/getRowStates";
import { getDataView } from "model/selectors/DataView/getDataView";

export function setAllSelectionStates(ctx: any, selectionState: boolean) {
  const dataView = getDataView(ctx);
  const dataTable = getDataTable(ctx);
  const revision = dataTable.revision;
  const rowIds = dataTable.rows.map(row => dataTable.getRowId(row));
  return flow(function*() {
    try {
      yield*crs_fieldBlur_ActionClick.runGenerator(function*() {
        yield getRowStates(ctx).loadValues(rowIds);
        // A refresh or filter may replace the rows while their states are loading.
        if (
          getDataTable(ctx) !== dataTable
          || dataTable.revision !== revision
          || dataTable.rows.length !== rowIds.length
          || dataTable.rows.some((row, index) => dataTable.getRowId(row) !== rowIds[index])
        ) {
          dataView.isSelectionValid = false;
          return;
        }
        if (!(yield*resetInvalidSelection(ctx))) return;
        // Recovery may flush field-backed selection changes. Re-read rows by ID afterwards.
        if (getDataTable(ctx) !== dataTable
          || dataTable.rows.length !== rowIds.length
          || dataTable.rows.some((row, index) => dataTable.getRowId(row) !== rowIds[index])) {
          dataView.isSelectionValid = false;
          return;
        }
        const selectionMember = getSelectionMember(ctx);
        if (selectionMember) {
          const dataSourceField = getDataSourceFieldByName(ctx, selectionMember);
          if (!dataSourceField) {
            dataView.isSelectionValid = false;
            return;
          }
          for (const rowId of rowIds) {
            dataTable.setDirtyValue(dataTable.getRowById(rowId)!, selectionMember, selectionState);
          }
          yield*getFormScreenLifecycle(ctx).onFlushData();
          for (const rowId of rowIds) {
            const row = dataTable.getRowById(rowId);
            if (getDataTable(ctx) !== dataTable || !row
              || dataTable.getDirtyValues(row).has(selectionMember)) {
              dataView.isSelectionValid = false;
              return;
            }
            const newSelectionState = dataTable.getCellValueByDataSourceField(row, dataSourceField);
            yield*setSelectedStateRowId(ctx)(rowId, newSelectionState);
          }
        } else {
          for (const rowId of rowIds) {
            yield*setSelectedStateRowId(ctx)(rowId, selectionState);
          }
        }
        dataView.isSelectionValid = true;
      });
    } catch (e) {
      dataView.isSelectionValid = false;
      yield*handleError(ctx)(e);
      throw e;
    } finally {
      dataView.selectAllCheckboxChecked = dataView.dataTable.rows.length > 0
        && dataView.dataTable.rows.every(row =>
          dataView.isSelected(dataView.dataTable.getRowId(row))
        );
    }
  })();
}
