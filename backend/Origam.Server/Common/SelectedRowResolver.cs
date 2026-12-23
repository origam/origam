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

using System;
using System.Collections;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using Origam.DA;

namespace Origam.Server.Common;

internal static class SelectedRowResolver
{
    internal static List<DataRow> Resolve(
        DataTable table,
        IEnumerable ids,
        Func<object, DataRow> findRow,
        Func<object[], DataRowCollection> loadMissingRows,
        Action<IReadOnlyCollection<DataRow>> loadDataOfFoundRows
    )
    {
        var requestedIds = ids.Cast<object>().ToList();
        if (requestedIds.Count == 0)
        {
            return new List<DataRow>();
        }
        var keyColumn = table.PrimaryKey.Single();
        var selectedIds = requestedIds
            .Select(id => DatasetTools.ConvertValue(id, keyColumn.DataType))
            .Distinct()
            .ToList();
        var rowsById = new Dictionary<object, DataRow>();
        var missingIds = new List<object>();
        foreach (var id in selectedIds)
        {
            if (id == DBNull.Value)
            {
                throw new InvalidOperationException(Resources.ErrorRecordNotFound);
            }
            var row = findRow(id);
            if (row == null)
            {
                missingIds.Add(id);
            }
            else
            {
                rowsById.Add(id, row);
            }
        }
        loadDataOfFoundRows(rowsById.Values);
        if (missingIds.Count > 0)
        {
            var loadedRows = loadMissingRows(missingIds.ToArray());
            foreach (var id in missingIds)
            {
                // Database result order is not selection order. Only accept requested IDs.
                var row = loadedRows.Find(id);
                if (row == null)
                {
                    throw new InvalidOperationException(Resources.ErrorRecordNotFound);
                }
                rowsById.Add(id, row);
            }
        }
        return selectedIds.Select(id => rowsById[id]).ToList();
    }
}
