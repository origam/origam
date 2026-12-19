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

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { configure } from "mobx";
import { DropdownEditorTable } from "modules/Editors/DropdownEditor/DropdownEditorBody";

jest.mock("gui/Components/ScreenElements/Table/TableRendering/cells/cellsCommon", () => ({
  rowHeight: 25,
}));
jest.mock("modules/Editors/DropdownEditor/DropdownEditor", () => ({
  CtxDropdownEditor: undefined,
}));
jest.mock("utils/textMeasurement", () => ({
  getCanvasFontSize: () => "12px sans-serif",
  getTextWidth: () => 50,
}));

configure({ enforceActions: "never" });

function getHoveredCells() {
  return Array.from(document.querySelectorAll(".isHoveredRow")).map((cell) => cell.textContent);
}

test("highlights the whole hovered row immediately without rendering the cell contents again", () => {
  const renderBodyCell = jest.fn(
    (rowIndex: number, columnIndex: number) => `row ${rowIndex} column ${columnIndex}`
  );
  const drivers = {
    driverCount: 2,
    getDriver: (columnIndex: number) => ({
      headerCellDriver: { render: () => `header ${columnIndex}` },
      bodyCellDriver: {
        formattedText: () => "",
        render: (rowIndex: number) => renderBodyCell(rowIndex, columnIndex),
      },
    }),
  };
  render(React.createElement(DropdownEditorTable, {
    drivers: drivers as any,
    dataTable: { rowCount: 3 } as any,
    rectCtrl: { top: 0, left: 0, width: 300, height: 25, bottom: 25, right: 300 },
    beh: { scrollToRowIndex: undefined, handleScroll: jest.fn() } as any,
    rowHeight: 25,
  }));
  renderBodyCell.mockClear();

  fireEvent.mouseOver(screen.getByText("row 0 column 0"));
  expect(getHoveredCells()).toEqual(["row 0 column 0", "row 0 column 1"]);

  fireEvent.mouseOut(screen.getByText("row 0 column 0"));
  fireEvent.mouseOver(screen.getByText("row 1 column 1"));
  expect(getHoveredCells()).toEqual(["row 1 column 0", "row 1 column 1"]);

  fireEvent.mouseOut(screen.getByText("row 1 column 1"));
  expect(getHoveredCells()).toEqual([]);

  expect(renderBodyCell).not.toHaveBeenCalled();
});
