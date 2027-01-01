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

namespace Origam.Architect.Server.Services.CollectionEditor;

public class ChildItemCollectionEditor(
    TabService tabService,
    MenuItemService menuItemService,
    PropertyEditorService propertyEditorService,
    EditorPropertyFactory propertyFactory
) : ICollectionEditor
{
    public ISchemaItem GetOwnedItem(ISchemaItem item, PropertyInfo property, object member)
    {
        return
            member is ISchemaItem { DerivedFrom: null } child
            && child.ParentItemId == item.Id
            && GetMemberTypes(property).Contains(child.GetType())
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
        return propertyFactory.GetAvailableValues(propertyName, member);
    }

    public IEnumerable<(DropDownValue Option, Action Add)> GetNewMembers(
        ISchemaItem item,
        PropertyInfo property
    )
    {
        List<string> memberTypeNames = GetMemberTypes(property)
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

    public IPersistent CreateUnspecifiedMember(ISchemaItem item)
    {
        return null;
    }

    public void UpdateMember(TabData tab, IPersistent member, List<PropertyChange> changes)
    {
        tabService.ApplyChanges(tab, member, changes);
    }

    public void RemoveUnsavedMember(ISchemaItem item, IPersistent member)
    {
        item.ChildItems.Remove((ISchemaItem)member);
    }

    private static Type[] GetMemberTypes(PropertyInfo property)
    {
        return property.GetCustomAttribute<ChildItemCollectionAttribute>()?.MemberTypes ?? [];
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
