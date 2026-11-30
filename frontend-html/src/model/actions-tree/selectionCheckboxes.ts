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

export function hasSelectedRowId(ctx: any, id: string) {
  return getDataView(ctx).hasSelectedRowId(id);
}

export function setSelectedStateRowId(ctx: any) {
  return function*toggleSelectedId(id: string, newState: boolean) {
    getDataView(ctx).setSelectedState(id, newState);
  }
}


// Recovery starts with an explicitly empty selection, including field-backed checkboxes.
// Keep validity false until the caller successfully applies the user's new choice.
export function* resetInvalidSelection(ctx: any): Generator<any, boolean, any> {
  const dataView = getDataView(ctx);
  if (dataView.isSelectionValid) return true;

  const dataTable = getDataTable(ctx);
  const selectionMember = getSelectionMember(ctx);
  if (selectionMember) {
    const field = getDataSourceFieldByName(ctx, selectionMember);
    if (!field) return false;
    const rowIds = dataTable.allRows.map(row => dataTable.getRowId(row));
    for (const row of dataTable.allRows) {
      dataTable.deleteAdditionalCellData(row, selectionMember);
      dataTable.setDirtyValue(row, selectionMember, false);
    }
    yield*getFormScreenLifecycle(ctx).onFlushData();
    if (getDataTable(ctx) !== dataTable
      || dataTable.allRows.length !== rowIds.length
      || dataTable.allRows.some((row, index) =>
        dataTable.getRowId(row) !== rowIds[index]
        || dataTable.getDirtyValues(row).has(selectionMember)
        || dataTable.getCellValueByDataSourceField(row, field)
      )) {
      return false;
    }
  }
  dataView.selectedRowIds.clear();
  dataView.selectAllCheckboxChecked = false;
  return true;
}
