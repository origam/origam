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

using System.Collections;
using System.Data;
using NUnit.Framework;
using Origam.DA;
using Origam.Server.Common;

namespace Origam.ServerTests;

[TestFixture]
public class SelectedRowResolverTests
{
    private static DataTable CreateTable(params int[] ids)
    {
        var table = new DataTable("Record");
        table.PrimaryKey = new[] { table.Columns.Add("Id", typeof(int)) };
        table.Columns.Add("Value", typeof(string));
        foreach (var id in ids)
        {
            table.Rows.Add(id, "value-" + id);
        }
        table.AcceptChanges();
        return table;
    }

    [Test]
    public void PreservesSelectionOrderAcrossCachedAndDatabaseRows()
    {
        using var cached = CreateTable(2);
        using var loaded = CreateTable(3, 1, 99);
        var result = SelectedRowResolver.Resolve(
            cached,
            new[] { "1", "2", "3" },
            id => cached.Rows.Find(id),
            ids =>
            {
                Assert.That(ids, Is.EqualTo(new[] { 1, 3 }));
                return loaded.Rows;
            },
            _ => { }
        );

        Assert.That(result.Select(row => row["Id"]), Is.EqualTo(new[] { 1, 2, 3 }));
        var parameters = DatasetTools.RetrieveParameters(
            new Hashtable { ["FirstId"] = "Id" },
            result
        );
        Assert.That(parameters["FirstId"], Is.EqualTo(1));
    }

    [Test]
    public void LoadsDataOfAllCachedRowsInOneBatch()
    {
        using var cached = CreateTable(1, 2, 3);
        var batches = new List<object[]>();
        var result = SelectedRowResolver.Resolve(
            cached,
            new[] { 2, 1 },
            id => cached.Rows.Find(id),
            _ => throw new AssertionException("Cached rows should not be loaded again."),
            rows =>
            {
                batches.Add(rows.Select(row => row["Id"]).ToArray());
                foreach (var row in rows)
                {
                    row["Value"] = "loaded-" + row["Id"];
                }
            }
        );

        Assert.That(batches, Has.Count.EqualTo(1));
        Assert.That(batches[0], Is.EquivalentTo(new[] { 1, 2 }));
        Assert.That(
            result.Select(row => row["Value"]),
            Is.EqualTo(new[] { "loaded-2", "loaded-1" })
        );
    }

    [Test]
    public void MissingSelectedRowAbortsInsteadOfReturningPartialSelection()
    {
        using var cached = CreateTable(1);
        using var loaded = CreateTable(99);
        Assert.Throws<InvalidOperationException>(() =>
            SelectedRowResolver.Resolve(
                cached,
                new[] { 1, 2 },
                id => cached.Rows.Find(id),
                _ => loaded.Rows,
                _ => { }
            )
        );
    }

    [Test]
    public void LookupFailureIsNotSilentlyReplacedWithDatabaseData()
    {
        using var cached = CreateTable(1);
        Assert.Throws<DataException>(() =>
            SelectedRowResolver.Resolve(
                cached,
                new[] { 1 },
                _ => throw new DataException(),
                _ =>
                    throw new AssertionException(
                        "A lookup error must not trigger a fallback load."
                    ),
                _ => { }
            )
        );
    }

    [Test]
    public void DuplicateIdsAreProcessedOnce()
    {
        using var cached = CreateTable(1);
        var result = SelectedRowResolver.Resolve(
            cached,
            new object[] { "1", 1 },
            id => cached.Rows.Find(id),
            _ => throw new AssertionException("Unexpected data access."),
            _ => { }
        );
        Assert.That(result, Has.Count.EqualTo(1));
    }

    [Test]
    public void NullIdAbortsSelection()
    {
        using var table = CreateTable();
        Assert.Throws<InvalidOperationException>(() =>
            SelectedRowResolver.Resolve(
                table,
                new object[] { null },
                _ => throw new AssertionException("Unexpected data access."),
                _ => throw new AssertionException("Unexpected data access."),
                _ => { }
            )
        );
    }

    [Test]
    public void EmptySelectionDoesNotRequireAKeyOrLoadData()
    {
        using var table = new DataTable();
        var result = SelectedRowResolver.Resolve(
            table,
            Array.Empty<object>(),
            _ => throw new AssertionException("Unexpected data access."),
            _ => throw new AssertionException("Unexpected data access."),
            _ => throw new AssertionException("Unexpected data access.")
        );
        Assert.That(result, Is.Empty);
    }
}
