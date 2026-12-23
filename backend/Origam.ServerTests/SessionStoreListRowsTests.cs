#region license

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

#endregion

using System.Data;
using NUnit.Framework;
using Origam.Server;

namespace Origam.ServerTests;

[TestFixture]
public class SessionStoreListRowsTests
{
    private static DataTable CreateListTable(params int[] ids)
    {
        var table = CreateLoadedTable();
        table.Columns.Add(SessionStore.LIST_LOADED_COLUMN_NAME, typeof(bool));
        foreach (int id in ids)
        {
            table.Rows.Add(id, null, false);
        }
        table.AcceptChanges();
        return table;
    }

    private static DataTable CreateLoadedTable(params int[] ids)
    {
        var table = new DataTable("Record");
        table.PrimaryKey = new[] { table.Columns.Add("Id", typeof(int)) };
        table.Columns.Add("Value", typeof(string));
        foreach (int id in ids)
        {
            table.Rows.Add(id, "loaded-" + id);
        }
        return table;
    }

    [Test]
    public void EachListRowReceivesDataOfItsOwnRecord()
    {
        using var listTable = CreateListTable(1, 2, 3);
        using var loadedTable = CreateLoadedTable(3, 1);
        DataRow[] selectedRows = { listTable.Rows.Find(1), listTable.Rows.Find(3) };

        SessionStore.MergeLoadedListRows(selectedRows, loadedTable);

        Assert.That(
            selectedRows.Select(row => row["Value"]),
            Is.EqualTo(new[] { "loaded-1", "loaded-3" })
        );
        Assert.That(
            selectedRows.Select(row => row[SessionStore.LIST_LOADED_COLUMN_NAME]),
            Is.All.True
        );
        Assert.That(
            selectedRows.Select(row => row.RowState),
            Is.All.EqualTo(DataRowState.Unchanged)
        );
        Assert.That(listTable.Rows.Find(2)[SessionStore.LIST_LOADED_COLUMN_NAME], Is.False);
    }

    [Test]
    public void ListRowDeletedFromDatabaseIsReported()
    {
        using var listTable = CreateListTable(1, 2);
        using var loadedTable = CreateLoadedTable(1);
        DataRow[] selectedRows = { listTable.Rows.Find(1), listTable.Rows.Find(2) };

        var exception = Assert.Throws<ArgumentOutOfRangeException>(() =>
            SessionStore.MergeLoadedListRows(selectedRows, loadedTable)
        );
        Assert.That(exception.Message, Does.Contain("Row 2 not found in Record."));
    }
}
