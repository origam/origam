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
import { DataTable } from "model/entities/DataTable";
import { ScrollRowContainer } from "model/entities/ScrollRowContainer";
import { ListRowContainer } from "model/entities/ListRowContainer";
import { TablePanelView } from "model/entities/TablePanelView/TablePanelView";

jest.mock("uuid", () => ({ v4: () => "test-id" }));
jest.mock("xmlInterpreters/screenXml", () => ({}));
jest.mock("model/selectors/DataView/getDataView", () => ({ getDataView: (ctx: any) => ctx.selectedRowIds ? ctx : ctx.parent }));
jest.mock("model/selectors/DataView/getDataTable", () => ({ getDataTable: (ctx: any) => ctx.dataTable ?? ctx.parent?.dataTable }));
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
jest.mock("model/selectors/getRowContainer", () => ({ getRowContainer: () => ({}) }));
jest.mock("model/selectors/DataSources/getDataSourceFieldByName", () => ({
  getDataSourceFieldByName: (ctx: any) => ctx.selectionField,
}));

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(res => { resolve = res; });
  return { promise, resolve };
}

function createContext() {
  const selectedRowIds = new Set<string>();
  const execute = jest.fn();
  const dirtyValues = new Map<string, Map<string, any>>();
  const ctx: any = {
    selectedRowIds,
    isSelectionValid: true,
    selectAllCheckboxChecked: false,
    isSelected: (id: string) => ctx.selectionMember
      ? ctx.dataTable.getCellValueByDataSourceField(ctx.dataTable.getRowById(id), ctx.selectionField)
      : selectedRowIds.has(id),
    hasSelectedRowId: (id: string) => selectedRowIds.has(id),
    setSelectedState: jest.fn((id: string, state: boolean) => {
      if (state) selectedRowIds.add(id);
      else selectedRowIds.delete(id);
    }),
    updateSelectedIds() {},
    *reselectOrSelectFirst() {},
    formFocusManager: { stopAutoFocus: jest.fn() },
    rowStates: { loadValues: jest.fn().mockResolvedValue(undefined) },
    lifecycle: {
      *onExecuteAction(...args: any[]) { execute(...args); },
      *onFlushData() {
        for (const row of ctx.dataTable.allRows) {
          const dirty = ctx.dataTable.getDirtyValues(row);
          if (dirty.has(ctx.selectionMember)) row[1] = dirty.get(ctx.selectionMember);
          dirty.clear();
        }
      },
    },
    dataTable: {
      revision: 0,
      rows: [["A"], ["B"]],
      get allRows() { return this.rows; },
      setDirtyValue: jest.fn((row: string[], field: string, value: any) => {
        if (!dirtyValues.has(row[0])) dirtyValues.set(row[0], new Map());
        dirtyValues.get(row[0])!.set(field, value);
      }),
      deleteAdditionalCellData(row: string[], field: string) { dirtyValues.get(row[0])?.delete(field); },
      getDirtyValues(row: string[]) { return dirtyValues.get(row[0]) ?? new Map(); },
      getCellValueByDataSourceField(row: any[], field: any) {
        const dirty = dirtyValues.get(row[0]);
        return dirty?.has(field.name) ? dirty.get(field.name) : row[field.index];
      },
      getRowId: (row: string[]) => row[0],
      getRowById(id: string) { return this.rows.find((row: string[]) => row[0] === id); },
    },
  };
  const action: any = { isEnabled: true, mode: IActionMode.MultipleCheckboxes };
  return { ctx, action, execute };
}

function enableIndividualSelection(ctx: any) {
  ctx.applySelectionCellClick = (TablePanelView.prototype as any).applySelectionCellClick;
  ctx.isMultiSelectEnabled = true;
  ctx.getIsRowSelected = TablePanelView.prototype.getIsRowSelected;
}

function clickCheckbox(ctx: any, id: string) {
  return flow(() => TablePanelView.prototype.onSelectionCellClick.call(ctx, {}, ctx.dataTable.getRowById(id), id))();
}

function enableFieldSelection(ctx: any) {
  ctx.selectionMember = "Selected";
  ctx.selectionField = { name: "Selected", index: 1 };
  ctx.dataTable.rows = [["A", false], ["B", false]];
}

function createRealTable(ctx: any, kind: string) {
  const table = new DataTable({} as any);
  Object.defineProperty(table, "identifierDataIndex", { value: 0 });
  table.parent = ctx;
  ctx.dataTable = table;
  if (kind === "scroll") {
    table.rowsContainer = new ScrollRowContainer(row => row[0], ctx);
  } else {
    const container = new ListRowContainer(
      { orderings: [] } as any,
      { filteringFunction: () => undefined } as any,
      row => row[0], ctx
    );
    container.preloadLookups = function*() {};
    table.rowsContainer = container;
  }
  return table;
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


test.each([true, false])("missing selection field never restores validity (initially valid: %s)", async valid => {
  const { ctx } = createContext();
  enableIndividualSelection(ctx);
  ctx.isSelectionValid = valid;
  ctx.selectionMember = "MissingField";
  await clickCheckbox(ctx, "A");
  expect(ctx.isSelectionValid).toBe(false);
  expect(ctx.setSelectedState).not.toHaveBeenCalled();
});

test.each(["regular", "dialog"])("%s action rechecks enablement after acquiring the lock", async handler => {
  const { ctx, action, execute } = createContext();
  ctx.selectedRowIds.add("A");
  const loading = deferred();
  ctx.rowStates.loadValues.mockReturnValue(loading.promise);
  const selection = setAllSelectionStates(ctx, true);
  const execution = handler === "regular"
    ? actions.onActionClick(ctx)({}, action)
    : onSelectionDialogActionButtonClick(ctx)({}, action);
  action.isEnabled = false;
  loading.resolve();
  await Promise.all([selection, execution]);
  expect(execute).not.toHaveBeenCalled();
});

test.each(["list", "scroll"])("Select All detects same-ID refresh in the same %s table", async kind => {
  const { ctx, action, execute } = createContext();
  const table = createRealTable(ctx, kind);
  await table.setRecords([["A"], ["B"]]);
  const loading = deferred();
  ctx.rowStates.loadValues.mockReturnValue(loading.promise);
  const selection = setAllSelectionStates(ctx, true);
  const execution = actions.onActionClick(ctx)({}, action);
  // Lazy loaders can replace the row container directly, bypassing DataTable.setRecords.
  await table.rowsContainer.set([["A"], ["B"]], 0, undefined);
  loading.resolve();
  await Promise.all([selection, execution]);
  expect(ctx.isSelectionValid).toBe(false);
  expect(execute).not.toHaveBeenCalled();
  expect([...ctx.selectedRowIds]).toEqual([]);
});

test("individual recovery clears partial checkbox changes before applying the new choice", async () => {
  const { ctx } = createContext();
  const error = new Error("second checkbox failed");
  const setState = ctx.setSelectedState.getMockImplementation();
  ctx.setSelectedState.mockImplementationOnce(setState).mockImplementationOnce(() => { throw error; });
  await expect(setAllSelectionStates(ctx, true)).rejects.toThrow(error);
  expect([...ctx.selectedRowIds]).toEqual(["A"]);
  expect(ctx.isSelectionValid).toBe(false);
  enableIndividualSelection(ctx);
  await clickCheckbox(ctx, "B");
  expect(ctx.isSelectionValid).toBe(true);
  expect([...ctx.selectedRowIds]).toEqual(["B"]);
});

test("field-backed recovery flushes a reset before restoring validity", async () => {
  const { ctx } = createContext();
  enableIndividualSelection(ctx);
  enableFieldSelection(ctx);
  const flush = ctx.lifecycle.onFlushData;
  ctx.lifecycle.onFlushData = function*() {
    // Model a server accepting only the first row before the request fails.
    ctx.dataTable.rows[0][1] = true;
    throw new Error("partial flush");
  };
  await expect(setAllSelectionStates(ctx, true)).rejects.toThrow("partial flush");
  expect(ctx.dataTable.rows[0][1]).toBe(true);
  const statesDuringRecovery: boolean[] = [];
  ctx.lifecycle.onFlushData = function*() {
    statesDuringRecovery.push(ctx.isSelectionValid);
    yield*flush();
  };
  await clickCheckbox(ctx, "B");
  expect(statesDuringRecovery).toEqual([false, false]);
  expect(ctx.dataTable.rows).toEqual([["A", false], ["B", true]]);
  expect([...ctx.selectedRowIds]).toEqual(["B"]);
  expect(ctx.isSelectionValid).toBe(true);
});

test("a failed reset keeps actions blocked and does not apply the new choice", async () => {
  const { ctx, action, execute } = createContext();
  enableIndividualSelection(ctx);
  enableFieldSelection(ctx);
  ctx.isSelectionValid = false;
  ctx.dataTable.rows[0][1] = true;
  ctx.lifecycle.onFlushData = function*() { throw new Error("reset failed"); };
  await expect(clickCheckbox(ctx, "B")).rejects.toThrow("reset failed");
  await actions.onActionClick(ctx)({}, action);
  expect(ctx.isSelectionValid).toBe(false);
  expect(execute).not.toHaveBeenCalled();
});

test("a reset denied by a rule cannot restore selection validity", async () => {
  const { ctx } = createContext();
  enableIndividualSelection(ctx);
  enableFieldSelection(ctx);
  ctx.isSelectionValid = false;
  const flush = ctx.lifecycle.onFlushData;
  ctx.lifecycle.onFlushData = function*() {
    yield*flush();
    ctx.dataTable.rows[0][1] = true;
  };
  await clickCheckbox(ctx, "B");
  expect(ctx.isSelectionValid).toBe(false);
  expect(ctx.setSelectedState).not.toHaveBeenCalled();
});


test.each(["list", "scroll"])("same-ID row substitution invalidates pending Select All in a %s table", async kind => {
  const { ctx } = createContext();
  const table = createRealTable(ctx, kind);
  await table.setRecords([["A", 1], ["B", 1]]);
  const loading = deferred();
  ctx.rowStates.loadValues.mockReturnValue(loading.promise);
  const selection = setAllSelectionStates(ctx, true);
  table.substituteRecords([["A", 2], ["B", 2]]);
  loading.resolve();
  await selection;
  expect(ctx.isSelectionValid).toBe(false);
  expect([...ctx.selectedRowIds]).toEqual([]);
});

test("successful Select All recovery clears selections outside the refreshed rows", async () => {
  const { ctx } = createContext();
  ctx.isSelectionValid = false;
  ctx.selectedRowIds.add("old-partial-row");
  await setAllSelectionStates(ctx, true);
  expect([...ctx.selectedRowIds]).toEqual(["A", "B"]);
  expect(ctx.isSelectionValid).toBe(true);
});
