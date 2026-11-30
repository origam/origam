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


import { flow } from "mobx";
import { setAllSelectionStates } from "model/actions-tree/setAllSelectionStates";
import actions from "model/actions-ui-tree/actions";
import { onSelectionDialogActionButtonClick } from "model/actions-ui/SelectionDialog/onSelectionDialogActionButtonClick";
import { IActionMode } from "model/entities/types/IAction";
import { crs_fieldBlur_ActionClick } from "model/actions/actionSync";
import { TablePanelView } from "model/entities/TablePanelView/TablePanelView";

jest.mock("uuid", () => ({ v4: () => "test-id" }));
jest.mock("xmlInterpreters/screenXml", () => ({}));
jest.mock("model/selectors/DataView/getDataView", () => ({ getDataView: (ctx: any) => ctx }));
jest.mock("model/selectors/DataView/getDataTable", () => ({ getDataTable: (ctx: any) => ctx.dataTable }));
jest.mock("model/selectors/DataView/getSelectionMember", () => ({ getSelectionMember: (ctx: any) => ctx.selectionMember }));
jest.mock("model/selectors/RowState/getRowStates", () => ({ getRowStates: (ctx: any) => ctx.rowStates }));
jest.mock("model/selectors/FormScreen/getFormScreenLifecycle", () => ({ getFormScreenLifecycle: (ctx: any) => ctx.lifecycle }));
jest.mock("model/selectors/DataView/getGridId", () => ({ getGridId: () => "grid" }));
jest.mock("model/selectors/DataView/getEntity", () => ({ getEntity: () => "Record" }));
jest.mock("model/selectors/TablePanelView/getSelectedRowId", () => ({ getSelectedRowId: () => "A" }));
jest.mock("model/selectors-tree", () => ({
  __esModule: true,
  default: { selectionCheckboxes: { getSelectedRowIds: (ctx: any) => ctx.selectedRowIds } },
}));
jest.mock("model/actions/handleError", () => ({ handleError: () => function*() {} }));
jest.mock("model/actions-tree/selectionCheckboxes", () => ({
  hasSelectedRowId: (ctx: any, id: string) => ctx.selectedRowIds.has(id),
  setSelectedStateRowId: (ctx: any) => function*(id: string, state: boolean) {
    if (state) ctx.selectedRowIds.add(id);
    else ctx.selectedRowIds.delete(id);
  },
}));

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(res => { resolve = res; });
  return { promise, resolve };
}

function createContext() {
  const selectedRowIds = new Set<string>();
  const execute = jest.fn();
  const ctx: any = {
    selectedRowIds,
    isSelectionValid: true,
    selectAllCheckboxChecked: false,
    isSelected: (id: string) => selectedRowIds.has(id),
    formFocusManager: { stopAutoFocus: jest.fn() },
    rowStates: { loadValues: jest.fn().mockResolvedValue(undefined) },
    lifecycle: {
      *onExecuteAction(...args: any[]) { execute(...args); },
      *onFlushData() {},
    },
    dataTable: {
      rows: [["A"], ["B"]],
      getRowId: (row: string[]) => row[0],
      getRowById(id: string) { return this.rows.find((row: string[]) => row[0] === id); },
    },
  };
  const action: any = { isEnabled: true, mode: IActionMode.MultipleCheckboxes };
  return { ctx, action, execute };
}

afterEach(() => {
  expect(crs_fieldBlur_ActionClick.tokensIn).toBe(0);
});

test("workflow waits for Select All before taking a selection snapshot", async () => {
  const { ctx, action, execute } = createContext();
  const loading = deferred();
  ctx.rowStates.loadValues.mockReturnValue(loading.promise);
  ctx.selectedRowIds.add("A");
  const selection = setAllSelectionStates(ctx, true);
  const execution = actions.onActionClick(ctx)({}, action);
  expect(execute).not.toHaveBeenCalled();
  loading.resolve();
  await Promise.all([selection, execution]);
  expect(execute).toHaveBeenCalledWith("grid", "Record", action, ["A", "B"]);
});

test("Select All does not select replacement rows after a refresh", async () => {
  const { ctx } = createContext();
  const loading = deferred();
  ctx.rowStates.loadValues.mockReturnValue(loading.promise);
  const selection = setAllSelectionStates(ctx, true);
  ctx.dataTable.rows = [["C"], ["D"]];
  loading.resolve();
  await selection;
  expect(Array.from(ctx.selectedRowIds)).toEqual([]);
  expect(ctx.selectAllCheckboxChecked).toBe(false);
});

test("Select All is discarded when the table is replaced with the same IDs", async () => {
  const { ctx } = createContext();
  const loading = deferred();
  ctx.rowStates.loadValues.mockReturnValue(loading.promise);
  const selection = setAllSelectionStates(ctx, true);
  ctx.dataTable = { ...ctx.dataTable, rows: [["A"], ["B"]] };
  loading.resolve();
  await selection;
  expect(Array.from(ctx.selectedRowIds)).toEqual([]);
});

test("an individual checkbox change waits for pending Select All", async () => {
  const { ctx } = createContext();
  const loading = deferred();
  ctx.rowStates.loadValues.mockReturnValue(loading.promise);
  ctx.applySelectionCellClick = (TablePanelView.prototype as any).applySelectionCellClick;
  ctx.isMultiSelectEnabled = true;
  ctx.getIsRowSelected = (id: string) => ctx.selectedRowIds.has(id);
  const selection = setAllSelectionStates(ctx, true);
  const individual = flow(() => TablePanelView.prototype.onSelectionCellClick.call(ctx, {}, ["A"], "A"))();
  loading.resolve();
  await Promise.all([selection, individual]);
  expect(Array.from(ctx.selectedRowIds)).toEqual(["B"]);
});

test("overlapping Select All changes finish in click order", async () => {
  const { ctx } = createContext();
  const first = deferred();
  const second = deferred();
  ctx.rowStates.loadValues.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const select = setAllSelectionStates(ctx, true);
  const deselect = setAllSelectionStates(ctx, false);
  expect(ctx.rowStates.loadValues).toHaveBeenCalledTimes(1);
  first.resolve();
  await select;
  second.resolve();
  await deselect;
  expect(Array.from(ctx.selectedRowIds)).toEqual([]);
  expect(ctx.selectAllCheckboxChecked).toBe(false);
});

test("failed row-state loading releases the lock and restores the header", async () => {
  const { ctx } = createContext();
  const error = new Error("Row states failed");
  ctx.selectAllCheckboxChecked = true;
  ctx.rowStates.loadValues.mockRejectedValue(error);
  await expect(setAllSelectionStates(ctx, true)).rejects.toThrow(error);
  expect(ctx.selectAllCheckboxChecked).toBe(false);
});


test("selection-dialog actions also wait for checkbox changes", async () => {
  const { ctx, action, execute } = createContext();
  const loading = deferred();
  ctx.rowStates.loadValues.mockReturnValue(loading.promise);
  const selection = setAllSelectionStates(ctx, true);
  const execution = onSelectionDialogActionButtonClick(ctx)({}, action);
  expect(execute).not.toHaveBeenCalled();
  loading.resolve();
  await Promise.all([selection, execution]);
  expect(execute).toHaveBeenCalledWith("grid", "Record", action, ["A", "B"]);
});

test("an action rechecks its enabled state after pending deselection", async () => {
  const { ctx, action, execute } = createContext();
  const loading = deferred();
  ctx.selectedRowIds.add("A");
  Object.defineProperty(action, "isEnabled", { get: () => ctx.selectedRowIds.size > 0 });
  ctx.rowStates.loadValues.mockReturnValue(loading.promise);
  const selection = setAllSelectionStates(ctx, false);
  const execution = actions.onActionClick(ctx)({}, action);
  loading.resolve();
  await Promise.all([selection, execution]);
  expect(execute).not.toHaveBeenCalled();
});


test("an invalidated Select All cannot execute the previous selection", async () => {
  const { ctx, action, execute } = createContext();
  const loading = deferred();
  ctx.selectedRowIds.add("A");
  ctx.rowStates.loadValues.mockReturnValue(loading.promise);
  const selection = setAllSelectionStates(ctx, true);
  const execution = actions.onActionClick(ctx)({}, action);
  ctx.dataTable.rows = [["A"], ["C"]];
  loading.resolve();
  await Promise.all([selection, execution]);
  expect(ctx.isSelectionValid).toBe(false);
  expect(execute).not.toHaveBeenCalled();
});

test("a new checkbox choice restores validity after cancelled Select All", async () => {
  const { ctx } = createContext();
  ctx.isSelectionValid = false;
  ctx.applySelectionCellClick = (TablePanelView.prototype as any).applySelectionCellClick;
  ctx.isMultiSelectEnabled = true;
  ctx.getIsRowSelected = (id: string) => ctx.selectedRowIds.has(id);
  await flow(() => TablePanelView.prototype.onSelectionCellClick.call(ctx, {}, ["A"], "A"))();
  expect(ctx.isSelectionValid).toBe(true);
  expect(Array.from(ctx.selectedRowIds)).toEqual(["A"]);
});
