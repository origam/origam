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


import { DataTable } from "model/entities/DataTable";
import { DataSource } from "model/entities/DataSource";
import { DataSourceField } from "model/entities/DataSourceField";
import { DataView } from "model/entities/DataView";
import { CheckboxSelection } from "model/entities/CheckboxSelection";
import { ScrollRowContainer } from "model/entities/ScrollRowContainer";
import { IProperty } from "model/entities/types/IProperty";
import { IRowState } from "model/entities/types/IRowState";

jest.mock("uuid", () => ({ v4: () => "test-id" }));
jest.mock("xmlInterpreters/screenXml", () => ({}));
jest.mock("model/selectors/getRowContainer", () => ({ getRowContainer: () => ({}) }));

function createTable(fields = [new DataSourceField({ name: "Id", index: 0 }),
  new DataSourceField({ name: "Name", index: 1 }),
  new DataSourceField({ name: "__Errors", index: 2 })]) {
  const table = new DataTable({} as any);
  const dataSource = new DataSource({
    entity: "Record", identifier: "Id", lookupCacheKey: "Record", dataStructureEntityId: "record",
    fields, rowState: {} as IRowState,
  });
  const view = {
    $type_IDataView: 1,
    properties: [{ id: "Id", dataIndex: 0 } as IProperty],
    dataSource,
    dataTable: table,
    tablePanelView: { groupingConfiguration: { isGrouping: false } },
    checkboxSelection: new CheckboxSelection(),
  };
  table.parent = view;
  table.rowsContainer = new ScrollRowContainer(row => row[0], view);
  table.rowsContainer.appendRecords([["A", "old", null]]);
  return { table, view, row: table.getRowById("A")! };
}

test("field-blur updates ignore unmodeled values and still replace the modal row", () => {
  const { table, view, row } = createTable();
  table.setDirtyValue(row, "Name", "new");
  table.setFormDirtyValue(row, "Name", "new");
  const returnedRow = ["A", "new", null, "extra server value"];
  expect(() => DataView.prototype.substituteRecords.call(view, [returnedRow])).not.toThrow();
  expect(table.getRowById("A")).toEqual(returnedRow);
  expect(table.additionalRowData.has("A")).toBe(false);
});

test("cleanup uses modeled indices even when field indices contain gaps", () => {
  const { table, row } = createTable([
    new DataSourceField({ name: "Id", index: 0 }),
    new DataSourceField({ name: "Name", index: 2 }),
  ]);
  table.setDirtyValue(row, "Name", "new");
  expect(() => table.clearRecordDirtyValues([["A", "unmodeled", "new"]])).not.toThrow();
  expect(table.additionalRowData.has("A")).toBe(false);
});

test("omitted fields keep pending edits while acknowledged fields are cleaned", () => {
  const { table, row } = createTable();
  table.setDirtyValue(row, "Name", "unsent edit");
  table.setFormDirtyValue(row, "Name", "unsent form edit");
  table.setDirtyValue(row, "Id", "A");
  table.clearRecordDirtyValues([["A"]]);
  const dirty = table.getAdditionalRowDataById("A")!;
  expect(dirty.dirtyValues.has("Id")).toBe(false);
  expect(dirty.dirtyValues.get("Name")).toBe("unsent edit");
  expect(dirty.dirtyFormValues.get("Name")).toBe("unsent form edit");
});

test("rule-adjusted field values still clear the corresponding pending edits", () => {
  const { table, row } = createTable();
  table.setDirtyValue(row, "Name", "entered value");
  table.setFormDirtyValue(row, "Name", "entered value");
  table.clearRecordDirtyValues([["A", "adjusted value", null]]);
  expect(table.additionalRowData.has("A")).toBe(false);
});

test("an unloaded original row does not cause cleanup to discard unacknowledged edits", () => {
  const { table, row } = createTable();
  table.setDirtyValue(row, "Name", "pending edit");
  table.setFormDirtyValue(row, "Name", "pending form edit");
  table.rowsContainer.clear();
  expect(() => table.clearRecordDirtyValues([["A", "older response", null, "extra"]])).not.toThrow();
  const dirty = table.getAdditionalRowDataById("A")!;
  expect(dirty.dirtyValues.get("Name")).toBe("pending edit");
  expect(dirty.dirtyFormValues.get("Name")).toBe("pending form edit");
});

test("an unloaded original row still allows cleanup of explicitly acknowledged edits", () => {
  const { table, row } = createTable();
  table.setDirtyValue(row, "Name", "accepted edit");
  table.setFormDirtyValue(row, "Name", "accepted edit");
  table.rowsContainer.clear();
  table.clearRecordDirtyValues([["A", "accepted edit", null]]);
  expect(table.additionalRowData.has("A")).toBe(false);
});
