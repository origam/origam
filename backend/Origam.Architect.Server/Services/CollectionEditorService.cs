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
using Origam.Architect.Server.Utils;
using Origam.DA.ObjectPersistence;
using Origam.Schema;
using Origam.Schema.WorkflowModel;

namespace Origam.Architect.Server.Services;

public class CollectionEditorService(
    TabService tabService,
    MenuItemService menuItemService,
    PropertyEditorService propertyEditorService,
    EditorPropertyFactory propertyFactory
)
{
    public CollectionData GetCollection(CollectionModel input)
    {
        TabData tab = tabService.OpenDefaultTab(input.SchemaItemId);
        return ToCollectionData(tab, GetCollectionProperty(tab.Item, input.PropertyName));
    }

    public CollectionData AddMember(NewCollectionMemberModel input)
    {
        TabData tab = tabService.OpenDefaultTab(input.SchemaItemId);
        PropertyInfo property = GetCollectionProperty(tab.Item, input.PropertyName);
        Action add = GetNewMembers(tab.Item, property)
            .FirstOrDefault(newMember => newMember.Option.Value.Equals(input.NewMember))
            .Add;
        if (add == null)
        {
            throw new UserOrigamException(
                string.Format(Strings.Property_ValueNotOffered, property.Name, input.NewMember)
            );
        }

        add();
        tab.IsDirty = true;
        return ToCollectionData(tab, property);
    }

    public CollectionData RemoveMember(CollectionMemberModel input)
    {
        TabData tab = tabService.OpenDefaultTab(input.SchemaItemId);
        PropertyInfo property = GetCollectionProperty(tab.Item, input.PropertyName);
        IPersistent member = GetMember<IPersistent>(tab.Item, property, input.MemberId);
        if (member.IsPersisted)
        {
            member.IsDeleted = true;
        }
        else if (member is SchemaItemAncestor ancestor)
        {
            tab.Item.Ancestors.Remove(ancestor);
        }
        else
        {
            tab.Item.ChildItems.Remove((ISchemaItem)member);
        }

        tab.IsDirty = true;
        return ToCollectionData(tab, property);
    }

    public CollectionData UpdateMember(CollectionMemberChangesModel input)
    {
        TabData tab = tabService.OpenDefaultTab(input.SchemaItemId);
        PropertyInfo property = GetCollectionProperty(tab.Item, input.PropertyName);
        ISchemaItem member = GetMember<ISchemaItem>(tab.Item, property, input.MemberId);
        tabService.ApplyChanges(tab, member, input.Changes);
        return ToCollectionData(tab, property);
    }

    private static PropertyInfo GetCollectionProperty(ISchemaItem item, string propertyName)
    {
        return PropertyUtils
            .GetVisibleProperties(item.GetType())
            .FirstOrDefault(property =>
                property.Name == propertyName
                && PropertyUtils.CanBeEdited(property)
                && PropertyUtils.IsCollection(property)
            )
            ?? throw new UserOrigamException(
                string.Format(Strings.Property_NotCollection, propertyName)
            );
    }

    private static T GetMember<T>(ISchemaItem item, PropertyInfo property, Guid memberId)
        where T : IPersistent
    {
        return PropertyUtils
            .GetCollectionMembers(property, item)
            .OfType<T>()
            .FirstOrDefault(member => member.Id == memberId)
            ?? throw new UserOrigamException(
                string.Format(Strings.Property_CollectionMemberNotFound, memberId, property.Name)
            );
    }

    private CollectionData ToCollectionData(TabData tab, PropertyInfo property)
    {
        return new CollectionData
        {
            Value = propertyFactory.Create(property, tab.Item).Value,
            Members = PropertyUtils
                .GetCollectionMembers(property, tab.Item)
                .Select(ToCollectionMember)
                .ToList(),
            NewMembers = GetNewMembers(tab.Item, property)
                .Select(newMember => newMember.Option)
                .ToList(),
            IsDirty = tab.IsDirty,
        };
    }

    private CollectionMember ToCollectionMember(object member)
    {
        return new CollectionMember(
            Id: (member as IPersistent)?.Id,
            Name: EditorPropertyFactory.GetMemberName(member),
            Properties: member is ISchemaItem item
                ? propertyEditorService.GetEditorPropertiesWithErrors(item)
                : propertyFactory.CreateReadOnlyProperties(member)
        );
    }

    private IEnumerable<(DropDownValue Option, Action Add)> GetNewMembers(
        ISchemaItem item,
        PropertyInfo property
    )
    {
        if (property.PropertyType == typeof(SchemaItemAncestorCollection))
        {
            return GetNewAncestors(item);
        }

        return property.PropertyType.GetGenericArguments() is [Type memberType]
            ? GetNewChildren(item, memberType)
            : [];
    }

    private IEnumerable<(DropDownValue Option, Action Add)> GetNewChildren(
        ISchemaItem item,
        Type memberType
    )
    {
        List<string> memberTypeNames = item
            .NewItemTypes.Where(type =>
                type.IsAssignableTo(memberType) && type != typeof(WorkflowTaskDependency)
            )
            .Select(type => type.FullName)
            .ToList();
        return menuItemService
            .GetMenuItems(item, item)
            .Where(menuItem => memberTypeNames.Contains(menuItem.TypeName))
            .Select(menuItem =>
                (
                    Option: new DropDownValue(
                        menuItem.Name ?? menuItem.Caption,
                        menuItem.Name ?? menuItem.TypeName
                    ),
                    Add: (Action)(() => AddChild(item, menuItem))
                )
            );
    }

    private void AddChild(ISchemaItem item, MenuItemInfo menuItem)
    {
        ISchemaItem child = tabService.CreateItem(item, menuItem.TypeName);
        if (menuItem.Name != null)
        {
            child.Name = menuItem.Name;
        }
    }

    private IEnumerable<(DropDownValue Option, Action Add)> GetNewAncestors(ISchemaItem item)
    {
        if (item.RootProvider == null)
        {
            return [];
        }

        List<Guid> ancestorIds = item
            .Ancestors.Cast<SchemaItemAncestor>()
            .Where(ancestor => !ancestor.IsDeleted)
            .Select(ancestor => ancestor.AncestorId)
            .ToList();
        return new AncestorItemConverter()
            .GetStandardValues(new Context(new SchemaItemAncestor { SchemaItem = item }))
            .Cast<ISchemaItem>()
            .Where(offeredItem =>
                !ancestorIds.Contains(offeredItem.Id)
                && !InheritsFrom(offeredItem, item.Id, visitedIds: [])
            )
            .Select(offeredItem =>
                (
                    Option: new DropDownValue(offeredItem.Name, offeredItem.Id.ToString()),
                    Add: (Action)(() => AddAncestor(item, offeredItem))
                )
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

    private static void AddAncestor(ISchemaItem item, ISchemaItem inheritedItem)
    {
        item.Ancestors.Add(
            new SchemaItemAncestor
            {
                SchemaItem = item,
                Ancestor = inheritedItem,
                PersistenceProvider = item.PersistenceProvider,
            }
        );
    }
}
