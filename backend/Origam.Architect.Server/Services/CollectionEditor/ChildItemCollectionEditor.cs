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

namespace Origam.Architect.Server.Services.CollectionEditor;

public class ChildItemCollectionEditor(
    TabService tabService,
    MenuItemService menuItemService,
    PropertyEditorService propertyEditorService,
    EditorPropertyFactory propertyFactory
) : ICollectionEditor
{
    public ISchemaItem GetOwnedItem(ISchemaItem item, object member)
    {
        return member is ISchemaItem { DerivedFrom: null } child && child.ParentItemId == item.Id
            ? child
            : null;
    }

    public List<EditorProperty> GetMemberProperties(object member)
    {
        return member is ISchemaItem child
            ? propertyEditorService.GetEditorPropertiesWithErrors(child)
            : propertyFactory.CreateReadOnlyProperties(member);
    }

    public DropDownValue[] GetDropDownValues(IPersistent member, string propertyName)
    {
        PropertyInfo property = PropertyUtils
            .GetVisibleProperties(member.GetType())
            .First(property =>
                property.Name == propertyName && PropertyUtils.CanBeEdited(property)
            );
        return propertyFactory.GetAvailableValues(property, member);
    }

    public IEnumerable<(DropDownValue Option, Action Add)> GetNewMembers(
        ISchemaItem item,
        PropertyInfo property
    )
    {
        Type[] memberTypes = property
            .GetCustomAttribute<ChildItemCollectionAttribute>()
            ?.MemberTypes
            ?? [];
        List<string> memberTypeNames = memberTypes.Select(type => type.FullName).ToList();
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

    public void UpdateMember(TabData tab, IPersistent member, List<PropertyChange> changes)
    {
        tabService.ApplyChanges(tab, member, changes);
    }

    public void RemoveUnsavedMember(ISchemaItem item, IPersistent member)
    {
        item.ChildItems.Remove((ISchemaItem)member);
    }

    private void AddChild(ISchemaItem item, MenuItemInfo menuItem)
    {
        ISchemaItem child = tabService.CreateItem(item, menuItem.TypeName);
        if (menuItem.Name != null)
        {
            child.Name = menuItem.Name;
        }
    }
}
