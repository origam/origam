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

using System.Reflection;
using System.Xml.Serialization;
using Origam.DA;
using Origam.DA.ObjectPersistence;
using Origam.Extensions;
using Origam.Schema;

namespace Origam.Architect.Server.Utils;

public static class PersistedStateReader
{
    private static readonly Type[] persistedValueAttributes =
    [
        typeof(XmlAttributeAttribute),
        typeof(XmlExternalFileReference),
        typeof(RuntimeConfigurableAttribute),
    ];

    public static List<object> Read(IPersistent part)
    {
        Type type = part.GetType();
        IEnumerable<object> values = Reflector
            .FindMembers(type, persistedValueAttributes)
            .Select(member => ReadValue(member.MemberInfo, part));
        IEnumerable<object> referencedIds = Reflector
            .FindMembers(type, typeof(XmlReferenceAttribute))
            .Select(member =>
                Reflector.GetValue(type, part, ((XmlReferenceAttribute)member.Attribute).IdField)
            );
        return values.Concat(referencedIds).Concat(GetMemberIds(part)).ToList();
    }

    private static object ReadValue(MemberInfo member, IPersistent part)
    {
        try
        {
            object value = member.GetValue(part);
            return value is "" ? null : value;
        }
        catch (Exception exception)
        {
            return exception.GetMessageWithCauses();
        }
    }

    private static IEnumerable<object> GetMemberIds(IPersistent part)
    {
        if (part is not ISchemaItem item)
        {
            return [];
        }

        return item
            .Ancestors.Cast<IPersistent>()
            .Concat(item.ChildItems.Where(child => child.DerivedFrom == null))
            .Where(member => !member.IsDeleted)
            .Select(member => member.Id)
            .Order()
            .Cast<object>();
    }
}
