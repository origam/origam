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

using System.Collections.Generic;
using System.Linq;
using Origam.DA.Service;
using Origam.Schema;

namespace Origam.OrigamEngine.ModelTransfer;

internal static class ModelRules
{
    public static void Check(ISchemaItem item)
    {
        RuleTools.DoOnFirstViolation(
            item,
            violation => throw GetRefusal(Strings.ErrorItemCannotBeSaved, item, violation.Message)
        );
        foreach (ISchemaItem child in GetOwnChildren(item))
        {
            Check(child);
        }
    }

    public static void CheckSaved(ISchemaItem item)
    {
        if (!item.IsPersisted)
        {
            throw GetRefusal(Strings.ErrorItemNotSaved, item, reason: null);
        }
        foreach (ISchemaItem child in GetOwnChildren(item))
        {
            CheckSaved(child);
        }
    }

    private static IEnumerable<ISchemaItem> GetOwnChildren(ISchemaItem item)
    {
        return item.ChildItems.Where(child => child.DerivedFrom == null);
    }

    private static UserOrigamException GetRefusal(string template, ISchemaItem item, string reason)
    {
        return new UserOrigamException(
            string.Format(
                template,
                item.ModelDescription() ?? item.ItemType,
                MoveToPackage.GetPath(item),
                reason
            )
        );
    }
}
