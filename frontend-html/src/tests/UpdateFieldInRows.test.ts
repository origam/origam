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
import { FormScreenLifecycle02 } from "model/entities/FormScreenLifecycle/FormScreenLifecycle";
import { UpdateRequestAggregator } from "model/entities/FormScreenLifecycle/UpdateRequestAggregator";
import { processCRUDResult } from "model/actions/DataLoading/processCRUDResult";

jest.mock("uuid", () => ({ v4: () => "test-id" }));
jest.mock("xmlInterpreters/screenXml", () => ({}));
jest.mock("model/selectors/getSessionId", () => ({ getSessionId: () => "session" }));
jest.mock("model/actions/DataLoading/processCRUDResult", () => ({
  processCRUDResult: jest.fn(function*() {}),
}));

function createLifecycle(updateObject: jest.Mock, requestSaveAfterUpdate = false) {
  const lifecycle = new FormScreenLifecycle02();
  lifecycle._updateRequestAggregator = new UpdateRequestAggregator({ updateObject });
  const dirtyRow = ["B"];
  const dataView: any = {
    id: "view",
    entity: "Record",
    formFocusManager: { stopAutoFocus: jest.fn() },
    dataTable: {
      getDirtyValueRows: () => [dirtyRow],
      getDirtyValues: () => new Map([["Other", "pending edit"]]),
      getRowId: (row: string[]) => row[0],
      getRowById: () => dirtyRow,
    },
  };
  (lifecycle as any).parent = { $type_IFormScreen: 1, dataViews: [dataView], requestSaveAfterUpdate };
  const saveSession = jest.spyOn(lifecycle, "saveSession").mockImplementation(function*(): any {});
  return { lifecycle, dataView, saveSession };
}

function resetSelection(lifecycle: FormScreenLifecycle02, dataView: any) {
  return flow(() => lifecycle.updateFieldInRows(dataView, ["A", "B"], "Selected", false))();
}

beforeEach(() => {
  jest.mocked(processCRUDResult).mockClear();
});

test("updating a field submits only that field of the given rows", async () => {
  const response: any[] = [];
  const updateObject = jest.fn().mockResolvedValue(response);
  const { lifecycle, dataView, saveSession } = createLifecycle(updateObject);
  await resetSelection(lifecycle, dataView);
  expect(updateObject).toHaveBeenCalledTimes(1);
  expect(updateObject.mock.calls[0][0]).toMatchObject({
    SessionFormIdentifier: "session",
    Entity: "Record",
    UpdateData: [
      { RowId: "A", Values: { Selected: false } },
      { RowId: "B", Values: { Selected: false } },
    ],
  });
  expect(processCRUDResult).toHaveBeenCalledWith(dataView, response, false, dataView);
  expect(saveSession).not.toHaveBeenCalled();
  expect(lifecycle.flushDataEntered).toBe(0);
});

test("updating a field saves the session when the screen requests it", async () => {
  const { lifecycle, dataView, saveSession } = createLifecycle(jest.fn().mockResolvedValue([]), true);
  await resetSelection(lifecycle, dataView);
  expect(saveSession).toHaveBeenCalledTimes(1);
});

test("a failed field update is reported and does not block later row deletion", async () => {
  const { lifecycle, dataView } = createLifecycle(jest.fn().mockRejectedValue(new Error("update failed")));
  await expect(resetSelection(lifecycle, dataView)).rejects.toThrow("update failed");
  expect(processCRUDResult).not.toHaveBeenCalled();
  expect(lifecycle.flushDataEntered).toBe(0);
});

test("a field update waits for a running row deletion", async () => {
  const updateObject = jest.fn().mockResolvedValue([]);
  const { lifecycle, dataView } = createLifecycle(updateObject);
  const enqueue = jest.spyOn(lifecycle.updateRequestAggregator, "enqueue");
  lifecycle.deleteRowEntered = 1;
  const update = resetSelection(lifecycle, dataView);
  expect(enqueue).not.toHaveBeenCalled();
  lifecycle.deleteRowEntered = 0;
  await update;
  expect(updateObject).toHaveBeenCalledTimes(1);
});

test("a flush merged with a field update processes the shared response only once", async () => {
  const updateObject = jest.fn().mockResolvedValue([]);
  const { lifecycle, dataView } = createLifecycle(updateObject);
  await Promise.all([
    resetSelection(lifecycle, dataView),
    flow(() => lifecycle.flushData())(),
  ]);
  expect(updateObject).toHaveBeenCalledTimes(1);
  expect(updateObject.mock.calls[0][0].UpdateData).toEqual([
    { RowId: "A", Values: { Selected: false } },
    { RowId: "B", Values: { Selected: false, Other: "pending edit" } },
  ]);
  expect(processCRUDResult).toHaveBeenCalledTimes(1);
});
