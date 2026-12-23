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

import { fixRowIdentifier } from "utils/dataRow";

test("converts a non-string identifier to a string", () => {
  expect(fixRowIdentifier([42, "value"], 0)).toEqual(["42", "value"]);
});

// Select All detects replaced rows by reference, so every stored row must be a new object.
test.each([
  ["a string identifier", ["A", "value"]],
  ["a numeric identifier", [42, "value"]],
  ["a missing identifier", [null, "value"]],
])("returns a copy for %s", (_, row) => {
  const original = [...row];
  const fixed = fixRowIdentifier(row, 0);
  expect(fixed).not.toBe(row);
  expect(row).toEqual(original);
});
