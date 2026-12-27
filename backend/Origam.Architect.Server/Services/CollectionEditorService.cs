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
            throw CreateNotOfferedException(property.Name, input.NewMember);
        }

        tab.RememberSavedState(tab.Item);
        add();
        return ToCollectionData(tab, property);
    }

    public CollectionData RemoveMember(CollectionMemberModel input)
    {
        TabData tab = tabService.OpenDefaultTab(input.SchemaItemId);
        PropertyInfo property = GetCollectionProperty(tab.Item, input.PropertyName);
        IPersistent member = GetMember(tab.Item, property, input.MemberId);
        tab.RememberSavedState(tab.Item);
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

        return ToCollectionData(tab, property);
    }

    public CollectionData UpdateMember(CollectionMemberChangesModel input)
    {
        TabData tab = tabService.OpenDefaultTab(input.SchemaItemId);
        PropertyInfo property = GetCollectionProperty(tab.Item, input.PropertyName);
        IPersistent member = GetMember(tab.Item, property, input.MemberId);
        if (member is SchemaItemAncestor ancestor)
        {
            input.Changes.ForEach(change => CheckIsOffered(ancestor, change));
        }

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

    private static IPersistent GetMember(ISchemaItem item, PropertyInfo property, Guid memberId)
    {
        return PropertyUtils
            .GetCollectionMembers(property, item)
            .OfType<IPersistent>()
            .FirstOrDefault(member => member.Id == memberId)
            ?? throw new UserOrigamException(
                string.Format(Strings.Property_CollectionMemberNotFound, memberId, property.Name)
            );
    }

    private void CheckIsOffered(SchemaItemAncestor ancestor, PropertyChange change)
    {
        if (GetOfferedItems(ancestor).All(item => item.Id.ToString() != change.Value))
        {
            throw CreateNotOfferedException(change.Name, change.Value);
        }
    }

    private static UserOrigamException CreateNotOfferedException(string propertyName, string value)
    {
        return new UserOrigamException(
            string.Format(Strings.Property_ValueNotOffered, propertyName, value)
        );
    }

    private CollectionData ToCollectionData(TabData tab, PropertyInfo property)
    {
        return new CollectionData
        {
            Id = tab.Item.Id,
            Name = tab.Item.Name,
            Value = propertyFactory.Create(property, tab.Item).Value,
            Members = PropertyUtils
                .GetCollectionMembers(property, tab.Item)
                .Select(ToCollectionMember)
                .ToList(),
            NewMembers = GetNewMembers(tab.Item, property)
                .Select(newMember => newMember.Option)
                .ToList(),
            UnspecifiedAncestor = IsAncestorCollection(property)
                ? ToCollectionMember(CreateUnspecifiedAncestor(tab.Item))
                : null,
            IsDirty = tab.IsDirty,
        };
    }

    private CollectionMember ToCollectionMember(object member)
    {
        return new CollectionMember(
            Id: (member as IPersistent)?.Id,
            Name: EditorPropertyFactory.GetMemberName(member),
            Properties: member switch
            {
                ISchemaItem item => propertyEditorService.GetEditorPropertiesWithErrors(item),
                SchemaItemAncestor ancestor => propertyFactory.CreateAncestorProperties(
                    ancestor,
                    GetOfferedItems(ancestor)
                ),
                _ => propertyFactory.CreateReadOnlyProperties(member),
            }
        );
    }

    private IEnumerable<(DropDownValue Option, Action Add)> GetNewMembers(
        ISchemaItem item,
        PropertyInfo property
    )
    {
        if (IsAncestorCollection(property))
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

    private static bool IsAncestorCollection(PropertyInfo property)
    {
        return property.PropertyType == typeof(SchemaItemAncestorCollection);
    }

    private static SchemaItemAncestor CreateUnspecifiedAncestor(ISchemaItem item)
    {
        return new SchemaItemAncestor
        {
            SchemaItem = item,
            PersistenceProvider = item.PersistenceProvider,
        };
    }

    private IEnumerable<(DropDownValue Option, Action Add)> GetNewAncestors(ISchemaItem item)
    {
        SchemaItemAncestor newAncestor = CreateUnspecifiedAncestor(item);
        return GetOfferedItems(newAncestor)
            .Select(offeredItem =>
                (
                    Option: new DropDownValue(offeredItem.Name, offeredItem.Id.ToString()),
                    Add: (Action)(() => AddAncestor(newAncestor, offeredItem))
                )
            );
    }

    private IEnumerable<ISchemaItem> GetOfferedItems(SchemaItemAncestor ancestor)
    {
        ISchemaItem item = ancestor.SchemaItem;
        if (item.RootProvider == null)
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
        SchemaItemAncestorCollection ancestors = newAncestor.SchemaItem.Ancestors;
        SchemaItemAncestor removedAncestor = ancestors
            .Cast<SchemaItemAncestor>()
            .FirstOrDefault(ancestor =>
                ancestor.IsDeleted && ancestor.AncestorId == inheritedItem.Id
            );
        if (removedAncestor != null)
        {
            ancestors.Remove(removedAncestor);
            removedAncestor.IsDeleted = false;
            ancestors.Add(removedAncestor);
            return;
        }

        newAncestor.Ancestor = inheritedItem;
        ancestors.Add(newAncestor);
    }
}
