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
import { askYesNoQuestion } from "gui/Components/Dialog/DialogUtils";
import { setAllSelectionStates } from "model/actions-tree/setAllSelectionStates";
import actions from "model/actions-ui-tree/actions";
import { onSelectionDialogActionButtonClick } from "model/actions-ui/SelectionDialog/onSelectionDialogActionButtonClick";
import { IActionMode } from "model/entities/types/IAction";
import { uiActionCriticalSection } from "model/actions/actionSync";
import { DataTable } from "model/entities/DataTable";
import { DataView } from "model/entities/DataView";
import { ScrollRowContainer } from "model/entities/ScrollRowContainer";
import { ListRowContainer } from "model/entities/ListRowContainer";
import { TablePanelView } from "model/entities/TablePanelView/TablePanelView";
import { CheckboxSelection } from "model/entities/CheckboxSelection";
import { MAX_CHUNKS_TO_HOLD } from "gui/Workbench/ScreenArea/TableView/InfiniteScrollLoader";

jest.mock("gui/Components/Dialog/DialogUtils", () => ({ askYesNoQuestion: jest.fn() }));
jest.mock("model/selectors/getOpenedScreen", () => ({ getOpenedScreen: () => ({ tabTitle: "Screen" }) }));
jest.mock("uuid", () => ({ v4: () => "test-id" }));
jest.mock("xmlInterpreters/screenXml", () => ({}));
jest.mock("model/selectors/DataView/getDataView", () => ({ getDataView: (ctx: any) => ctx.checkboxSelection ? ctx : ctx.parent }));
jest.mock("model/selectors/DataView/getDataTable", () => ({ getDataTable: (ctx: any) => ctx.dataTable ?? ctx.parent?.dataTable }));
jest.mock("model/selectors/DataView/getSelectionMember", () => ({ getSelectionMember: (ctx: any) => ctx.selectionMember }));
jest.mock("model/selectors/RowState/getRowStates", () => ({ getRowStates: (ctx: any) => ctx.rowStates }));
jest.mock("model/selectors/FormScreen/getFormScreenLifecycle", () => ({ getFormScreenLifecycle: (ctx: any) => ctx.lifecycle }));
jest.mock("model/selectors/DataView/getGridId", () => ({ getGridId: () => "grid" }));
jest.mock("model/selectors/DataView/getEntity", () => ({ getEntity: () => "Record" }));
jest.mock("model/selectors/TablePanelView/getSelectedRowId", () => ({ getSelectedRowId: () => "A" }));
jest.mock("model/selectors-tree", () => ({
  __esModule: true,
  default: { selectionCheckboxes: { getSelectedRowIds: (ctx: any) => ctx.checkboxSelection.selectedIds } },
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
  const execute = jest.fn();
  const dirtyValues = new Map<string, Map<string, any>>();
  const ctx: any = {
    checkboxSelection: new CheckboxSelection(),
    tablePanelView: {
      lastSelectedRowId: undefined,
      selectionTargetState: true,
      resetSelectionRange: TablePanelView.prototype.resetSelectionRange,
    },
    isSelected: (id: string) => ctx.selectionMember
      ? ctx.dataTable.getCellValueByDataSourceField(ctx.dataTable.getRowById(id), ctx.selectionField)
      : ctx.checkboxSelection.selectedIds.has(id),
    hasSelectedRowId: (id: string) => ctx.checkboxSelection.selectedIds.has(id),
    setSelectedState: jest.fn((id: string, state: boolean) => {
      if (state) {
        ctx.checkboxSelection.selectedIds.add(id);
      } else {
        ctx.checkboxSelection.selectedIds.delete(id);
      }
    }),
    updateSelectedIds() {},
    *reselectOrSelectFirst() {},
    formFocusManager: { stopAutoFocus: jest.fn() },
    rowStates: { loadValues: jest.fn().mockResolvedValue(undefined) },
    lifecycle: {
      *onExecuteAction(...args: any[]) { execute(...args); },
      *onFlushData() {
        for (const row of ctx.dataTable.getDirtyValueRows()) {
          const dirty = ctx.dataTable.getDirtyValues(row);
          if (dirty.has(ctx.selectionMember)) {
            row[1] = dirty.get(ctx.selectionMember);
          }
          dirty.clear();
        }
      },
      *updateFieldInRows(_dataView: any, rowIds: string[], _fieldName: string, newValue: any) {
        for (const id of rowIds) {
          ctx.dataTable.getRowById(id)[ctx.selectionField.index] = newValue;
        }
      },
    },
    dataTable: {
      rows: [["A"], ["B"]],
      get allRows() { return this.rows; },
      setDirtyValue: jest.fn((row: string[], field: string, value: any) => {
        if (!dirtyValues.has(row[0])) {
          dirtyValues.set(row[0], new Map());
        }
        dirtyValues.get(row[0])!.set(field, value);
      }),
      deleteAdditionalCellData(row: string[], field: string) { dirtyValues.get(row[0])?.delete(field); },
      getDirtyValues(row: string[]) { return dirtyValues.get(row[0]) ?? new Map(); },
      hasRowDirtyValues(row: string[]) { return this.getDirtyValues(row).size > 0; },
      getDirtyValueRows: DataTable.prototype.getDirtyValueRows,
      getCellValueByDataSourceField(row: any[], field: any) {
        const dirty = dirtyValues.get(row[0]);
        return dirty?.has(field.name) ? dirty.get(field.name) : row[field.index];
      },
      getRowId: (row: string[]) => row[0],
      getRowById(id: string) { return this.allRows.find((row: string[]) => row[0] === id); },
    },
  };
  ctx.dataTable.parent = ctx;
  const action: any = {
    // Like Action.isEnabled, a MultipleCheckboxes action is disabled by an invalid selection.
    get isEnabled() {
      return ctx.checkboxSelection.isValid;
    },
    mode: IActionMode.MultipleCheckboxes,
  };
  return { ctx, action, execute };
}

function enableIndividualSelection(ctx: any) {
  ctx.tablePanelView = ctx;
  ctx.resetSelectionRange = TablePanelView.prototype.resetSelectionRange;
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

function recordResets(ctx: any) {
  const resets: { rowIds: string[], fieldName: string, newValue: any }[] = [];
  const updateFieldInRows = ctx.lifecycle.updateFieldInRows;
  ctx.lifecycle.updateFieldInRows = function*(dataView: any, rowIds: string[], fieldName: string, newValue: any) {
    resets.push({ rowIds, fieldName, newValue });
    yield*updateFieldInRows(dataView, rowIds, fieldName, newValue);
  };
  return resets;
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

beforeEach(() => {
  jest.mocked(askYesNoQuestion).mockReset().mockResolvedValue(false);
});

afterEach(() => {
  expect(uiActionCriticalSection.tokensIn).toBe(0);
});

test("workflow waits for Select All before taking a selection snapshot", async () => {
  const { ctx, action, execute } = createContext();
  const loading = deferred();
  ctx.rowStates.loadValues.mockReturnValue(loading.promise);
  ctx.checkboxSelection.selectedIds.add("A");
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
  expect(Array.from(ctx.checkboxSelection.selectedIds)).toEqual([]);
  expect(ctx.checkboxSelection.isSelectAllChecked).toBe(false);
});

test("Select All is discarded when the table is replaced with the same IDs", async () => {
  const { ctx } = createContext();
  const loading = deferred();
  ctx.rowStates.loadValues.mockReturnValue(loading.promise);
  const selection = setAllSelectionStates(ctx, true);
  ctx.dataTable = { ...ctx.dataTable, rows: [["A"], ["B"]] };
  loading.resolve();
  await selection;
  expect(Array.from(ctx.checkboxSelection.selectedIds)).toEqual([]);
});

test("an individual checkbox change waits for pending Select All", async () => {
  const { ctx } = createContext();
  const loading = deferred();
  ctx.rowStates.loadValues.mockReturnValue(loading.promise);
  ctx.applySelectionCellClick = (TablePanelView.prototype as any).applySelectionCellClick;
  ctx.isMultiSelectEnabled = true;
  ctx.getIsRowSelected = (id: string) => ctx.checkboxSelection.selectedIds.has(id);
  const selection = setAllSelectionStates(ctx, true);
  const individual = flow(() => TablePanelView.prototype.onSelectionCellClick.call(ctx, {}, ["A"], "A"))();
  loading.resolve();
  await Promise.all([selection, individual]);
  expect(Array.from(ctx.checkboxSelection.selectedIds)).toEqual(["B"]);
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
  expect(Array.from(ctx.checkboxSelection.selectedIds)).toEqual([]);
  expect(ctx.checkboxSelection.isSelectAllChecked).toBe(false);
});

test("failed row-state loading releases the lock and restores the header", async () => {
  const { ctx } = createContext();
  const error = new Error("Row states failed");
  ctx.checkboxSelection.isSelectAllChecked = true;
  ctx.rowStates.loadValues.mockRejectedValue(error);
  await expect(setAllSelectionStates(ctx, true)).rejects.toThrow(error);
  expect(ctx.checkboxSelection.isSelectAllChecked).toBe(false);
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
  ctx.checkboxSelection.selectedIds.add("A");
  Object.defineProperty(action, "isEnabled", { get: () => ctx.checkboxSelection.selectedIds.size > 0 });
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
  ctx.checkboxSelection.selectedIds.add("A");
  ctx.rowStates.loadValues.mockReturnValue(loading.promise);
  const selection = setAllSelectionStates(ctx, true);
  const execution = actions.onActionClick(ctx)({}, action);
  ctx.dataTable.rows = [["A"], ["C"]];
  loading.resolve();
  await Promise.all([selection, execution]);
  expect(ctx.checkboxSelection.isValid).toBe(false);
  expect(execute).not.toHaveBeenCalled();
});

test("a new checkbox choice restores validity after cancelled Select All", async () => {
  const { ctx } = createContext();
  ctx.checkboxSelection.invalidate();
  ctx.applySelectionCellClick = (TablePanelView.prototype as any).applySelectionCellClick;
  ctx.isMultiSelectEnabled = true;
  ctx.getIsRowSelected = (id: string) => ctx.checkboxSelection.selectedIds.has(id);
  await flow(() => TablePanelView.prototype.onSelectionCellClick.call(ctx, {}, ["A"], "A"))();
  expect(ctx.checkboxSelection.isValid).toBe(true);
  expect(Array.from(ctx.checkboxSelection.selectedIds)).toEqual(["A"]);
});


test.each([true, false])("missing selection field never restores validity (initially valid: %s)", async valid => {
  const { ctx } = createContext();
  enableIndividualSelection(ctx);
  if (!valid) {
    ctx.checkboxSelection.invalidate();
  }
  ctx.selectionMember = "MissingField";
  await clickCheckbox(ctx, "A");
  expect(ctx.checkboxSelection.isValid).toBe(false);
  expect(ctx.setSelectedState).not.toHaveBeenCalled();
});

test.each(["regular", "dialog"])("%s action rechecks enablement after acquiring the lock", async handler => {
  const { ctx, action, execute } = createContext();
  ctx.checkboxSelection.selectedIds.add("A");
  const loading = deferred();
  ctx.rowStates.loadValues.mockReturnValue(loading.promise);
  const selection = setAllSelectionStates(ctx, true);
  const execution = handler === "regular"
    ? actions.onActionClick(ctx)({}, action)
    : onSelectionDialogActionButtonClick(ctx)({}, action);
  Object.defineProperty(action, "isEnabled", { get: () => false });
  loading.resolve();
  await Promise.all([selection, execution]);
  expect(execute).not.toHaveBeenCalled();
});

// This test and the same-ID substitution test below guard the reference comparison in
// setAllSelectionStates. They fail if a refresh stops replacing row objects.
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
  expect(ctx.checkboxSelection.isValid).toBe(false);
  expect(execute).not.toHaveBeenCalled();
  expect([...ctx.checkboxSelection.selectedIds]).toEqual([]);
});

test("individual recovery clears partial checkbox changes before applying the new choice", async () => {
  const { ctx } = createContext();
  const error = new Error("second checkbox failed");
  const setState = ctx.setSelectedState.getMockImplementation();
  ctx.setSelectedState.mockImplementationOnce(setState).mockImplementationOnce(() => { throw error; });
  await expect(setAllSelectionStates(ctx, true)).rejects.toThrow(error);
  expect([...ctx.checkboxSelection.selectedIds]).toEqual(["A"]);
  expect(ctx.checkboxSelection.isValid).toBe(false);
  enableIndividualSelection(ctx);
  await clickCheckbox(ctx, "B");
  expect(ctx.checkboxSelection.isValid).toBe(true);
  expect([...ctx.checkboxSelection.selectedIds]).toEqual(["B"]);
});

test("field-backed recovery saves a reset before restoring validity", async () => {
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
  const updateFieldInRows = ctx.lifecycle.updateFieldInRows;
  ctx.lifecycle.updateFieldInRows = function*(...args: any[]) {
    statesDuringRecovery.push(ctx.checkboxSelection.isValid);
    yield*updateFieldInRows(...args);
  };
  ctx.lifecycle.onFlushData = function*() {
    statesDuringRecovery.push(ctx.checkboxSelection.isValid);
    yield*flush();
  };
  await clickCheckbox(ctx, "B");
  expect(statesDuringRecovery).toEqual([false, false]);
  expect(ctx.dataTable.rows).toEqual([["A", false], ["B", true]]);
  expect([...ctx.checkboxSelection.selectedIds]).toEqual(["B"]);
  expect(ctx.checkboxSelection.isValid).toBe(true);
});

test("a failed reset keeps actions blocked and does not apply the new choice", async () => {
  const { ctx, action, execute } = createContext();
  enableIndividualSelection(ctx);
  enableFieldSelection(ctx);
  ctx.checkboxSelection.invalidate();
  ctx.checkboxSelection.trackUpdatedRow("A");
  ctx.dataTable.rows[0][1] = true;
  ctx.lifecycle.updateFieldInRows = function*() { throw new Error("reset failed"); };
  await expect(clickCheckbox(ctx, "B")).rejects.toThrow("reset failed");
  await actions.onActionClick(ctx)({}, action);
  expect(ctx.checkboxSelection.isValid).toBe(false);
  expect(execute).not.toHaveBeenCalled();
});

test("a reset denied by a rule cannot restore selection validity", async () => {
  const { ctx } = createContext();
  enableIndividualSelection(ctx);
  enableFieldSelection(ctx);
  ctx.checkboxSelection.invalidate();
  ctx.checkboxSelection.trackUpdatedRow("A");
  ctx.lifecycle.updateFieldInRows = function*() {
    ctx.dataTable.rows[0][1] = true;
  };
  await clickCheckbox(ctx, "B");
  expect(ctx.checkboxSelection.isValid).toBe(false);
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
  expect(ctx.checkboxSelection.isValid).toBe(false);
  expect([...ctx.checkboxSelection.selectedIds]).toEqual([]);
});

test("successful Select All recovery clears only tracked selections outside the refreshed rows", async () => {
  const { ctx } = createContext();
  ctx.checkboxSelection.invalidate();
  ctx.checkboxSelection.selectedIds.add("old-partial-row");
  ctx.checkboxSelection.selectedIds.add("unaffected-row");
  ctx.checkboxSelection.trackUpdatedRow("old-partial-row");
  await setAllSelectionStates(ctx, true);
  expect([...ctx.checkboxSelection.selectedIds]).toEqual(["unaffected-row", "A", "B"]);
  expect(ctx.checkboxSelection.isValid).toBe(true);
});


test("recovery preserves selections unrelated to the failed operation", async () => {
  const { ctx } = createContext();
  const error = new Error("second checkbox failed");
  ctx.checkboxSelection.selectedIds.add("unrelated-hidden-row");
  const setState = ctx.setSelectedState.getMockImplementation();
  ctx.setSelectedState.mockImplementationOnce(setState).mockImplementationOnce(() => { throw error; });
  await expect(setAllSelectionStates(ctx, true)).rejects.toThrow(error);
  expect([...ctx.checkboxSelection.recoveryRowIds]).toEqual(["A", "B"]);
  enableIndividualSelection(ctx);
  await clickCheckbox(ctx, "B");
  expect([...ctx.checkboxSelection.selectedIds]).toEqual(["unrelated-hidden-row", "B"]);
  expect(ctx.checkboxSelection.isValid).toBe(true);
  expect(ctx.checkboxSelection.recoveryRowIds.size).toBe(0);
});

test("field recovery resets affected hidden rows and leaves unrelated edits alone", async () => {
  const { ctx } = createContext();
  enableFieldSelection(ctx);
  enableIndividualSelection(ctx);
  const table = createRealTable(ctx, "list");
  await table.setRecords([["A", false], ["B", false], ["C", true], ["D", true]]);
  const container = table.rowsContainer as ListRowContainer;
  container.sortedIds = ["A", "B"];
  ctx.checkboxSelection.selectedIds.add("C");
  ctx.checkboxSelection.selectedIds.add("D");
  const flush = ctx.lifecycle.onFlushData;
  ctx.lifecycle.onFlushData = function*() {
    table.getRowById("A")![1] = true;
    throw new Error("partial flush");
  };
  await expect(setAllSelectionStates(ctx, true)).rejects.toThrow("partial flush");
  // A is now filtered out; C and D were never part of the failed operation.
  container.sortedIds = ["B", "C"];
  table.setDirtyValue(table.getRowById("D")!, "Other", "unrelated edit");
  table.setDirtyValue(table.getRowById("A")!, "Other", "edit of an affected row");
  const resets = recordResets(ctx);
  const flushes: string[][] = [];
  ctx.lifecycle.onFlushData = function*() {
    flushes.push(table.getDirtyValueRows().map(row => table.getRowId(row)));
    yield*flush();
  };
  await clickCheckbox(ctx, "B");
  expect(resets).toEqual([{ rowIds: ["A", "B"], fieldName: "Selected", newValue: false }]);
  expect(flushes).toEqual([["B"]]);
  expect([...table.getDirtyValues(table.getRowById("A")!)]).toEqual([["Other", "edit of an affected row"]]);
  expect(table.allRows).toEqual([["A", false], ["B", true], ["C", true], ["D", true]]);
  expect(table.getDirtyValues(table.getRowById("D")!).get("Other")).toBe("unrelated edit");
  expect([...ctx.checkboxSelection.selectedIds]).toEqual(["C", "D", "B"]);
  expect(ctx.checkboxSelection.isValid).toBe(true);
  expect(ctx.checkboxSelection.recoveryRowIds.size).toBe(0);
});

test("header cleanup cannot mask the original failure when checkbox state throws", async () => {
  const { ctx } = createContext();
  const original = new Error("original row-state failure");
  ctx.selectionMember = "MissingField";
  ctx.checkboxSelection.isSelectAllChecked = true;
  ctx.isSelected = () => { throw new Error("missing selection field"); };
  ctx.rowStates.loadValues.mockRejectedValue(original);
  await expect(setAllSelectionStates(ctx, true)).rejects.toBe(original);
  expect(ctx.checkboxSelection.isValid).toBe(false);
  expect(ctx.checkboxSelection.isSelectAllChecked).toBe(false);
});

test("missing selection field does not make Select All cleanup throw", async () => {
  const { ctx } = createContext();
  ctx.selectionMember = "MissingField";
  ctx.isSelected = () => { throw new Error("missing selection field"); };
  await expect(setAllSelectionStates(ctx, true)).resolves.toBeUndefined();
  expect(ctx.checkboxSelection.isValid).toBe(false);
  expect(ctx.checkboxSelection.isSelectAllChecked).toBe(false);
});

test("header read failures keep the selection invalid without escaping cleanup", async () => {
  const { ctx } = createContext();
  ctx.isSelected = () => { throw new Error("checkbox state unavailable"); };
  await expect(setAllSelectionStates(ctx, true)).resolves.toBeUndefined();
  expect(ctx.checkboxSelection.isValid).toBe(false);
  expect(ctx.checkboxSelection.isSelectAllChecked).toBe(false);
});

test("recovery resets the Shift anchor before applying a new checkbox choice", async () => {
  const { ctx } = createContext();
  enableIndividualSelection(ctx);
  ctx.checkboxSelection.invalidate();
  ctx.lastSelectedRowId = "A";
  ctx.selectionTargetState = false;
  ctx.checkboxSelection.trackUpdatedRow("A");
  ctx.checkboxSelection.selectedIds.add("A");
  ctx.dataTable.getExistingRowIdxById = (id: string) => ctx.dataTable.rows.findIndex((row: string[]) => row[0] === id);
  ctx.dataTable.getRowByExistingIdx = (index: number) => ctx.dataTable.rows[index];
  await flow(() => TablePanelView.prototype.onSelectionCellClick.call(ctx, { shiftKey: true }, ["B"], "B"))();
  expect([...ctx.checkboxSelection.selectedIds]).toEqual(["B"]);
  expect(ctx.lastSelectedRowId).toBe("B");
  expect(ctx.selectionTargetState).toBe(true);
  expect(ctx.checkboxSelection.isValid).toBe(true);
});

test("Select All recovery also resets the range-selection anchor", async () => {
  const { ctx } = createContext();
  ctx.checkboxSelection.invalidate();
  ctx.tablePanelView.lastSelectedRowId = "A";
  ctx.tablePanelView.selectionTargetState = false;
  await setAllSelectionStates(ctx, true);
  expect(ctx.tablePanelView.lastSelectedRowId).toBeUndefined();
  expect(ctx.tablePanelView.selectionTargetState).toBe(true);
});


async function prepareMissingRecovery() {
  const { ctx, action, execute } = createContext();
  enableFieldSelection(ctx);
  enableIndividualSelection(ctx);
  const table = createRealTable(ctx, "list");
  await table.setRecords([["A", false], ["B", false], ["C", false], ["D", true]]);
  const missingRow = table.getRowById("A")!;
  table.setDirtyValue(missingRow, "Selected", true);
  table.setDirtyValue(missingRow, "Other", "pending edit");
  table.setFormDirtyValue(missingRow, "Other", "pending form edit");
  table.setDirtyValue(table.getRowById("B")!, "Selected", true);
  table.setDirtyValue(table.getRowById("D")!, "Other", "unrelated edit");
  ctx.checkboxSelection.trackUpdatedRow("A");
  ctx.checkboxSelection.trackUpdatedRow("B");
  ctx.checkboxSelection.selectedIds.add("A");
  ctx.checkboxSelection.selectedIds.add("D");
  ctx.checkboxSelection.invalidate();
  // Simulate unloading/deletion without removing the pending edits stored by ID.
  await table.rowsContainer.set([["B", false], ["C", false], ["D", true]], 0, undefined);
  (table.rowsContainer as ListRowContainer).sortedIds = ["C"];
  return { ctx, action, execute, table };
}

test("missing-record recovery preserves edits on cancel and recovers after explicit discard", async () => {
  const { ctx, action, execute, table } = await prepareMissingRecovery();
  const missingEdits = table.additionalRowData.get("A")!;
  await clickCheckbox(ctx, "C");
  await actions.onActionClick(ctx)({}, action);
  expect(askYesNoQuestion).toHaveBeenCalledTimes(1);
  expect(jest.mocked(askYesNoQuestion).mock.calls[0][2]).toContain("Discard all pending local edits");
  expect(table.additionalRowData.get("A")).toBe(missingEdits);
  expect(missingEdits.dirtyValues.get("Other")).toBe("pending edit");
  expect(missingEdits.dirtyFormValues.get("Other")).toBe("pending form edit");
  expect(table.getDirtyValues(table.getRowById("B")!).get("Selected")).toBe(true);
  expect([...ctx.checkboxSelection.recoveryRowIds]).toEqual(["A", "B"]);
  expect([...ctx.checkboxSelection.selectedIds]).toEqual(["A", "D"]);
  expect(ctx.checkboxSelection.isValid).toBe(false);
  expect(execute).not.toHaveBeenCalled();

  jest.mocked(askYesNoQuestion).mockResolvedValue(true);
  await clickCheckbox(ctx, "C");
  expect(askYesNoQuestion).toHaveBeenCalledTimes(2);
  expect(table.additionalRowData.has("A")).toBe(false);
  expect(table.getRowById("B")![1]).toBe(false);
  expect(table.getRowById("C")![1]).toBe(true);
  expect(table.getDirtyValues(table.getRowById("D")!).get("Other")).toBe("unrelated edit");
  expect(ctx.checkboxSelection.recoveryRowIds.size).toBe(0);
  expect([...ctx.checkboxSelection.selectedIds]).toEqual(["D", "C"]);
  expect(ctx.checkboxSelection.isValid).toBe(true);
  await actions.onActionClick(ctx)({}, action);
  expect(execute).toHaveBeenCalledWith("grid", "Record", action, ["D", "C"]);
});

test("confirmed recovery also releases a deleted record without cached local edits", async () => {
  const { ctx, table } = await prepareMissingRecovery();
  table.additionalRowData.delete("A");
  jest.mocked(askYesNoQuestion).mockResolvedValue(true);
  await clickCheckbox(ctx, "C");
  expect(ctx.checkboxSelection.recoveryRowIds.size).toBe(0);
  expect(ctx.checkboxSelection.selectedIds.has("A")).toBe(false);
  expect(ctx.checkboxSelection.isValid).toBe(true);
});

test("a row reloaded while the discard question is open is recovered normally", async () => {
  const { ctx, table } = await prepareMissingRecovery();
  const missingEdits = table.additionalRowData.get("A")!;
  let answer!: (value: boolean) => void;
  jest.mocked(askYesNoQuestion).mockReturnValue(new Promise(resolve => { answer = resolve; }));
  const recovery = clickCheckbox(ctx, "C");
  expect(askYesNoQuestion).toHaveBeenCalledTimes(1);
  await table.rowsContainer.set([["A", true], ["B", false], ["C", false], ["D", true]], 0, undefined);
  (table.rowsContainer as ListRowContainer).sortedIds = ["C"];
  const resets = recordResets(ctx);
  answer(true);
  await recovery;
  expect(resets).toEqual([{ rowIds: ["A", "B"], fieldName: "Selected", newValue: false }]);
  expect(table.additionalRowData.get("A")).toBe(missingEdits);
  expect(table.getRowById("A")![1]).toBe(false);
  expect(ctx.checkboxSelection.isValid).toBe(true);
});

test("discard confirmation cannot clear edits from a replaced table", async () => {
  const { ctx, table } = await prepareMissingRecovery();
  const missingEdits = table.additionalRowData.get("A")!;
  let answer!: (value: boolean) => void;
  jest.mocked(askYesNoQuestion).mockReturnValue(new Promise(resolve => { answer = resolve; }));
  const recovery = clickCheckbox(ctx, "C");
  const replacement = createRealTable(ctx, "list");
  await replacement.setRecords([["C", false]]);
  answer(true);
  await recovery;
  expect(table.additionalRowData.get("A")).toBe(missingEdits);
  expect(missingEdits.dirtyValues.get("Other")).toBe("pending edit");
  expect([...ctx.checkboxSelection.recoveryRowIds]).toEqual(["A", "B"]);
  expect(ctx.checkboxSelection.isValid).toBe(false);
});

test("a displayed grouped row can be selected after the data table evicted it", async () => {
  const { ctx } = createContext();
  enableIndividualSelection(ctx);
  const table = createRealTable(ctx, "scroll");
  // Every expanded group appends its rows to the data table as a separate chunk.
  for (let i = 0; i <= MAX_CHUNKS_TO_HOLD; i++) {
    table.appendRecords([[`group ${i} row`]]);
  }
  const evictedRow = ["group 0 row"];
  expect(table.getRowById("group 0 row")).toBeUndefined();
  ctx.groupingConfiguration = { isGrouping: true };
  ctx.isLazyLoading = true;
  ctx.serverSideGrouper = { getRowById: (id: string) => id === evictedRow[0] ? evictedRow : undefined };
  await flow(() => TablePanelView.prototype.onSelectionCellClick.call(ctx, {}, evictedRow, evictedRow[0]))();
  expect([...ctx.checkboxSelection.selectedIds]).toEqual(["group 0 row"]);
  expect(ctx.checkboxSelection.isValid).toBe(true);
});

test("a row that disappeared before its checkbox click was processed is not selected", async () => {
  const { ctx } = createContext();
  enableIndividualSelection(ctx);
  ctx.groupingConfiguration = { isGrouping: false };
  await flow(() => TablePanelView.prototype.onSelectionCellClick.call(ctx, {}, ["C"], "C"))();
  expect([...ctx.checkboxSelection.selectedIds]).toEqual([]);
  expect(ctx.checkboxSelection.isValid).toBe(false);
});

test("Select All does not reselect records hidden by a filter during the flush", async () => {
  const { ctx } = createContext();
  enableFieldSelection(ctx);
  const table = createRealTable(ctx, "list");
  ctx.updateSelectedIds = DataView.prototype.updateSelectedIds;
  await table.setRecords([["A", false], ["B", false]]);
  const container = table.rowsContainer as ListRowContainer;
  ctx.checkboxSelection.selectedIds.add("A");
  const flush = ctx.lifecycle.onFlushData;
  ctx.lifecycle.onFlushData = function*() {
    yield*flush();
    // The filter finishes while the update request is still running.
    (container as any).filterConfiguration.filteringFunction = () => (row: any[]) => row[0] !== "A";
    yield container.updateSortAndFilter();
  };
  await setAllSelectionStates(ctx, true);
  expect(table.rows.map(row => table.getRowId(row))).toEqual(["B"]);
  expect([...ctx.checkboxSelection.selectedIds]).toEqual(["B"]);
  expect(ctx.checkboxSelection.isValid).toBe(true);
  expect(ctx.checkboxSelection.isSelectAllChecked).toBe(true);
});

test("an ordinary flush after a failed Select All does not submit hidden records", async () => {
  const { ctx } = createContext();
  enableFieldSelection(ctx);
  const table = createRealTable(ctx, "list");
  await table.setRecords([["A", false], ["B", false]]);
  table.setDirtyValue(table.getRowById("A")!, "Other", "unrelated edit");
  ctx.lifecycle.onFlushData = function*() { throw new Error("update failed"); };
  await expect(setAllSelectionStates(ctx, true)).rejects.toThrow("update failed");
  (table.rowsContainer as ListRowContainer).sortedIds = ["B"];
  expect(table.getDirtyValueRows().map(row => table.getRowId(row))).toEqual(["B"]);
});
