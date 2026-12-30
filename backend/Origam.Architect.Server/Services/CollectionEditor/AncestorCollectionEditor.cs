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
using Origam.Architect.Server.Models;
using Origam.Architect.Server.ReturnModels;
using Origam.DA.ObjectPersistence;
using Origam.Schema;
using Origam.Workbench.Services;

namespace Origam.Architect.Server.Services.CollectionEditor;

public class AncestorCollectionEditor(
    TabService tabService,
    SchemaService schemaService,
    EditorPropertyFactory propertyFactory
) : ICollectionEditor
{
    public ISchemaItem GetOwnedItem(ISchemaItem item, PropertyInfo property, object member)
    {
        return item;
    }

    public List<EditorProperty> GetMemberProperties(object member)
    {
        return propertyFactory.CreateAncestorProperties((SchemaItemAncestor)member);
    }

    public DropDownValue[] GetDropDownValues(IPersistent member, string propertyName)
    {
        return GetOfferedItems((SchemaItemAncestor)member)
            .Select(offeredItem => new DropDownValue(offeredItem.Name, offeredItem.Id))
            .ToArray();
    }

    public IEnumerable<(DropDownValue Option, Action Add)> GetNewMembers(
        ISchemaItem item,
        PropertyInfo property
    )
    {
        var newAncestor = (SchemaItemAncestor)CreateUnspecifiedMember(item);
        return GetOfferedItems(newAncestor)
            .Select(offeredItem =>
                (
                    Option: new DropDownValue(offeredItem.Name, offeredItem.Id.ToString()),
                    Add: (Action)(() => AddAncestor(newAncestor, offeredItem))
                )
            );
    }

    public IPersistent CreateUnspecifiedMember(ISchemaItem item)
    {
        return new SchemaItemAncestor
        {
            SchemaItem = item,
            PersistenceProvider = item.PersistenceProvider,
        };
    }

    public void UpdateMember(TabData tab, IPersistent member, List<PropertyChange> changes)
    {
        var ancestor = (SchemaItemAncestor)member;
        foreach (PropertyChange change in changes)
        {
            bool isOffered =
                change.Name == nameof(SchemaItemAncestor.Ancestor)
                && GetOfferedItems(ancestor).Any(item => item.Id.ToString() == change.Value);
            if (!isOffered)
            {
                throw new UserOrigamException(
                    string.Format(Strings.Property_ValueNotOffered, change.Name, change.Value)
                );
            }
        }

        tabService.ApplyChanges(tab, member, changes);
    }

    public void RemoveUnsavedMember(ISchemaItem item, IPersistent member)
    {
        item.Ancestors.Remove((SchemaItemAncestor)member);
    }

    private IEnumerable<ISchemaItem> GetOfferedItems(SchemaItemAncestor ancestor)
    {
        ISchemaItem item = ancestor.SchemaItem;
        if (item.RootProvider == null || !schemaService.CanEditItem(item))
        {
            return [];
        }

        List<Guid> otherAncestorIds = item
            .Ancestors.Cast<SchemaItemAncestor>()
            .Where(otherAncestor => otherAncestor.Id != ancestor.Id && !otherAncestor.IsDeleted)
            .Select(otherAncestor => otherAncestor.AncestorId)
            .ToList();
        return new AncestorItemConverter()
            .GetStandardValues(new Context(ancestor))
            .Cast<ISchemaItem>()
            .Where(offeredItem =>
                !otherAncestorIds.Contains(offeredItem.Id)
                && !InheritsFrom(offeredItem, item.Id, visitedIds: [])
            );
    }

    private bool InheritsFrom(ISchemaItem item, Guid ancestorId, HashSet<Guid> visitedIds)
    {
        if (!visitedIds.Add(item.Id))
        {
            return false;
        }

        ISchemaItem openedItem = tabService
            .GetOpenTabs()
            .FirstOrDefault(tab => tab.Id.Equals(TabId.Default(item.Id)))
            ?.Item;
        return (openedItem ?? item)
            .Ancestors.Cast<SchemaItemAncestor>()
            .Any(ancestor =>
                ancestor.AncestorId == ancestorId
                || (
                    ancestor.Ancestor is { } inheritedItem
                    && InheritsFrom(inheritedItem, ancestorId, visitedIds)
                )
            );
    }

    private static void AddAncestor(SchemaItemAncestor newAncestor, ISchemaItem inheritedItem)
    {
        newAncestor.Ancestor = inheritedItem;
        newAncestor.SchemaItem.Ancestors.Add(newAncestor);
    }
}
