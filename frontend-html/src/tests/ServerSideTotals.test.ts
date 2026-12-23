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
import { AggregationType } from "model/entities/types/AggregationType";

const mockGetAggregations = jest.fn();

jest.mock("uuid", () => ({ v4: () => "00000000-0000-0000-0000-000000000000" }));
jest.mock("xmlInterpreters/screenXml", () => ({}));
jest.mock("model/selectors/getApi", () => ({ getApi: () => ({ getAggregations: mockGetAggregations }) }));
jest.mock("model/selectors/getSessionId", () => ({ getSessionId: () => "session" }));
jest.mock("model/selectors/getMenuItemId", () => ({ getMenuItemId: () => "menu" }));
jest.mock("model/selectors/DataView/getDataStructureEntityId", () => ({ getDataStructureEntityId: () => "entity" }));
jest.mock("model/selectors/DataView/getUserFilters", () => ({ getUserFilters: () => "" }));
jest.mock("model/selectors/DataView/getUserFilterLookups", () => ({ getUserFilterLookups: () => ({}) }));
jest.mock("model/selectors/isInfiniteScrollingActive", () => ({ isInfiniteScrollingActive: () => true }));
jest.mock("model/selectors/isLazyLoading", () => ({ isLazyLoading: () => true }));
jest.mock("model/selectors/TablePanelView/getGroupingConfiguration", () => ({
  getGroupingConfiguration: (dataView: any) => ({ isGrouping: dataView.isGrouping }),
}));
jest.mock("model/actions/RowStates/refreshRowStates", () => ({ refreshRowStates: () => function*() {} }));
jest.mock("model/actions/WorkQueues/refreshWorkQueues", () => ({ refreshWorkQueues: () => function*() {} }));
jest.mock("model/selectors/TablePanelView/getTablePanelView", () => ({
  getTablePanelView: (dataView: any) => dataView.tablePanelView,
}));
jest.mock("model/selectors/FormScreen/getFormScreenLifecycle", () => ({
  getFormScreenLifecycle: (dataView: any) => dataView.formScreenLifecycle,
}));

function createLazyScreen() {
  const lifecycle = new FormScreenLifecycle02();
  const dataView: any = {
    formScreenLifecycle: lifecycle,
    aggregationData: [],
    isGrouping: false,
    saveViewState: jest.fn(),
    serverSideGrouper: { refresh: jest.fn() },
    setRowCount: jest.fn(),
    tablePanelView: {
      aggregations: { aggregationList: [{ ColumnName: "Amount", AggregationType: AggregationType.SUM }] },
    },
  };
  (lifecycle as any).parent = {
    $type_IFormScreen: 1,
    dataViews: [dataView],
    rootDataViews: [dataView],
    nonRootDataViews: [],
    setDirty: jest.fn(),
    clearDataCache: jest.fn(),
  };
  jest.spyOn(lifecycle, "readFirstChunkOfRows").mockImplementation(function*() {});
  jest.spyOn(lifecycle, "refreshLookups").mockImplementation(function*() {});
  return { lifecycle, dataView };
}

function aggregationResponse(column: string, type: AggregationType, value: number) {
  return [{ column, type, value }];
}

function sumResponse(value: number) {
  return aggregationResponse("Amount", AggregationType.SUM, value);
}

function rowCountResponse(value: number) {
  return aggregationResponse("Id", AggregationType.COUNT, value);
}

function holdResponses() {
  const respond: ((response: any) => void)[] = [];
  mockGetAggregations.mockImplementation(() => new Promise(resolve => respond.push(resolve)));
  return respond;
}

function respondWithTotals(totals: { sum: number, rowCount: number }) {
  mockGetAggregations.mockImplementation(async request =>
    request.AggregatedColumns[0].ColumnName === "Amount"
      ? sumResponse(totals.sum)
      : rowCountResponse(totals.rowCount)
  );
}

beforeEach(() => {
  mockGetAggregations.mockReset();
});

test("a late response of an older request does not overwrite newer aggregations", async () => {
  const { lifecycle, dataView } = createLazyScreen();
  const respond = holdResponses();
  const olderRequest = lifecycle.reloadAggregations(dataView);
  const newerRequest = lifecycle.reloadAggregations(dataView);

  respond[1](sumResponse(10));
  await newerRequest;
  respond[0](sumResponse(1000));
  await olderRequest;

  expect(dataView.aggregationData).toEqual([{ columnId: "Amount", type: AggregationType.SUM, value: 10 }]);
});

test("a late response does not restore aggregations the user has removed", async () => {
  const { lifecycle, dataView } = createLazyScreen();
  const respond = holdResponses();
  const pendingRequest = lifecycle.reloadAggregations(dataView);
  dataView.tablePanelView.aggregations.aggregationList = [];
  await lifecycle.reloadAggregations(dataView);

  respond[0](sumResponse(1000));
  await pendingRequest;

  expect(dataView.aggregationData).toEqual([]);
});

test("a late response of an older request does not overwrite a newer row count", async () => {
  const { lifecycle, dataView } = createLazyScreen();
  const respond = holdResponses();
  const olderRequest = lifecycle.updateTotalRowCount(dataView);
  const newerRequest = lifecycle.updateTotalRowCount(dataView);

  respond[1](rowCountResponse(2));
  await newerRequest;
  respond[0](rowCountResponse(500));
  await olderRequest;

  expect(dataView.setRowCount.mock.calls).toEqual([[2]]);
});

test("requests of different data views do not cancel each other", async () => {
  const { lifecycle, dataView } = createLazyScreen();
  const otherDataView = createLazyScreen().dataView;
  otherDataView.formScreenLifecycle = lifecycle;
  const respond = holdResponses();
  const requests = [lifecycle.reloadAggregations(dataView), lifecycle.reloadAggregations(otherDataView)];

  respond[0](sumResponse(1));
  respond[1](sumResponse(2));
  await Promise.all(requests);

  expect(dataView.aggregationData[0].value).toBe(1);
  expect(otherDataView.aggregationData[0].value).toBe(2);
});

test("refreshing a lazy screen reloads its aggregations together with its rows", async () => {
  const { lifecycle, dataView } = createLazyScreen();
  dataView.aggregationData = [{ columnId: "Amount", type: AggregationType.SUM, value: 1000 }];
  respondWithTotals({ sum: 10, rowCount: 2 });

  await flow(() => lifecycle.refreshSession())();

  expect(lifecycle.readFirstChunkOfRows).toHaveBeenCalledTimes(1);
  expect(dataView.setRowCount.mock.calls).toEqual([[2]]);
  expect(dataView.aggregationData[0].value).toBe(10);
});

test("refreshing a grouped lazy screen leaves the totals to the grouper", async () => {
  const { lifecycle, dataView } = createLazyScreen();
  dataView.isGrouping = true;

  await flow(() => lifecycle.refreshSession())();

  expect(dataView.serverSideGrouper.refresh).toHaveBeenCalledTimes(1);
  expect(mockGetAggregations).not.toHaveBeenCalled();
});
