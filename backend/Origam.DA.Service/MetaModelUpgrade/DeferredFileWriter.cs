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
using System.Collections.Concurrent;
using System.IO;

namespace Origam.DA.Service.MetaModelUpgrade;

class DeferredFileWriter : IFileWriter
{
    private readonly IFileWriter fileWriter = new FileWriter();
    private readonly ConcurrentQueue<Action> pendingChanges = new();

    public void Write(FileInfo file, string text)
    {
        pendingChanges.Enqueue(() => fileWriter.Write(file, text));
    }

    public void Delete(FileInfo file)
    {
        pendingChanges.Enqueue(() => fileWriter.Delete(file));
    }

    public void WritePendingChanges()
    {
        while (pendingChanges.TryDequeue(out Action change))
        {
            change();
        }
    }
}
