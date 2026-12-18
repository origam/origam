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

import "utils/arrays";
import { UpdateRequestAggregator } from "model/entities/FormScreenLifecycle/UpdateRequestAggregator";

const debounceMilliseconds = 170;

function createUpdate(text: string) {
  return {
    SessionFormIdentifier: "session",
    Entity: "AllDataTypes",
    UpdateData: [{ RowId: "row1", Values: { Text1: text } }],
  };
}

function createApiWithManualResponses() {
  const responses: { resolve: (result: any) => void; reject: (error: any) => void }[] = [];
  const updateObject = jest.fn(
    () => new Promise<any>((resolve, reject) => responses.push({ resolve, reject }))
  );
  return { updateObject, responses };
}

describe("UpdateRequestAggregator", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("should not settle a duplicate update before the running request is processed", async () => {
    const api = createApiWithManualResponses();
    const aggregator = new UpdateRequestAggregator(api);
    const events: string[] = [];

    const original = aggregator
      .enqueue(createUpdate("test"))
      .then(result => events.push(`original:${result}`));
    await jest.advanceTimersByTimeAsync(debounceMilliseconds);
    const duplicate = aggregator
      .enqueue(createUpdate("test"))
      .then(result => events.push(`duplicate:${result}`));
    await jest.advanceTimersByTimeAsync(debounceMilliseconds);

    expect(events).toEqual([]);

    api.responses[0].resolve("updated");
    await Promise.all([original, duplicate]);

    expect(events).toEqual(["original:updated", "duplicate:null"]);
    expect(api.updateObject).toHaveBeenCalledTimes(1);
  });

  it("should reject a duplicate update when the running request fails", async () => {
    const api = createApiWithManualResponses();
    const aggregator = new UpdateRequestAggregator(api);
    const error = new Error("update failed");

    const original = expect(aggregator.enqueue(createUpdate("test"))).rejects.toBe(error);
    await jest.advanceTimersByTimeAsync(debounceMilliseconds);
    const duplicate = expect(aggregator.enqueue(createUpdate("test"))).rejects.toBe(error);

    api.responses[0].reject(error);

    await Promise.all([original, duplicate]);
  });

  it("should send a changed value after the running request finishes", async () => {
    const api = createApiWithManualResponses();
    const aggregator = new UpdateRequestAggregator(api);

    const original = aggregator.enqueue(createUpdate("test"));
    await jest.advanceTimersByTimeAsync(debounceMilliseconds);
    const changed = aggregator.enqueue(createUpdate("changed"));
    api.responses[0].resolve("first");
    await original;
    await jest.advanceTimersByTimeAsync(0);

    expect(api.updateObject).toHaveBeenCalledTimes(2);
    api.responses[1].resolve("second");
    await expect(changed).resolves.toBe("second");
  });
});
