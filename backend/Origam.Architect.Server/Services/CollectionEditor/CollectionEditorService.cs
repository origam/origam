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
using Origam.Workbench.Services;

namespace Origam.Architect.Server.Services.CollectionEditor;

public class CollectionEditorService(
    TabService tabService,
    SchemaService schemaService,
    EditorPropertyFactory propertyFactory,
    AncestorCollectionEditor ancestorEditor,
    ChildItemCollectionEditor childItemEditor
)
{
    public CollectionData GetCollection(CollectionModel input)
    {
        TabData tab = tabService.OpenDefaultTab(input.SchemaItemId);
        return ToCollectionData(tab, GetCollectionProperty(tab.Item, input.PropertyName));
    }

    public DropDownValue[] GetDropDownValues(DropDownModel input)
    {
        ISchemaItem item = tabService.OpenDefaultTab(input.SchemaItemId.Value).Item;
        PropertyInfo property = GetCollectionProperty(item, input.CollectionName);
        IPersistent member = GetMember(item, property, input.MemberId);
        return GetEditor(property).GetDropDownValues(member, input.PropertyName);
    }

    public CollectionData AddMember(NewCollectionMemberModel input)
    {
        TabData tab = tabService.OpenDefaultTab(input.SchemaItemId);
        PropertyInfo property = GetCollectionProperty(tab.Item, input.PropertyName);
        Action add = GetEditor(property)
            .GetNewMembers(tab.Item, property)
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
        IPersistent member = GetMember(tab.Item, property, input.MemberId);
        CheckNotReadOnly(tab.Item, property, member);
        if (member.IsPersisted)
        {
            CheckNotReferenced(member);
            member.IsDeleted = true;
        }
        else
        {
            GetEditor(property).RemoveUnsavedMember(tab.Item, member);
        }

        tab.IsDirty = true;
        return ToCollectionData(tab, property);
    }

    public CollectionData UpdateMember(CollectionMemberChangesModel input)
    {
        TabData tab = tabService.OpenDefaultTab(input.SchemaItemId);
        PropertyInfo property = GetCollectionProperty(tab.Item, input.PropertyName);
        IPersistent member = GetMember(tab.Item, property, input.MemberId);
        CheckNotReadOnly(tab.Item, property, member);
        GetEditor(property).UpdateMember(tab, member, input.Changes);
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

    private ICollectionEditor GetEditor(PropertyInfo property)
    {
        return property.Name == nameof(ISchemaItem.Ancestors) ? ancestorEditor : childItemEditor;
    }

    private void CheckNotReadOnly(ISchemaItem item, PropertyInfo property, IPersistent member)
    {
        string readOnlyReason = GetReadOnlyReason(item, property, member);
        if (readOnlyReason != null)
        {
            throw new UserOrigamException(readOnlyReason);
        }
    }

    private static void CheckNotReferenced(IPersistent member)
    {
        try
        {
            (member as ISchemaItem)?.CheckNotReferenced();
        }
        catch (InvalidOperationException exception)
        {
            throw new UserOrigamException(exception.Message);
        }
    }

    private string GetReadOnlyReason(ISchemaItem item, PropertyInfo property, object member)
    {
        ISchemaItem ownedItem = GetEditor(property).GetOwnedItem(item, property, member);
        if (ownedItem == null)
        {
            return string.Format(
                Strings.Property_CollectionMemberNotOwned,
                EditorPropertyFactory.GetMemberName(member),
                item.Name
            );
        }

        return schemaService.CanEditItem(ownedItem)
            ? null
            : string.Format(
                Strings.Property_CollectionMemberOutsideActivePackage,
                EditorPropertyFactory.GetMemberName(ownedItem),
                ownedItem.PackageName
            );
    }

    private CollectionData ToCollectionData(TabData tab, PropertyInfo property)
    {
        ISchemaItem item = tab.Item;
        ICollectionEditor editor = GetEditor(property);
        IPersistent unspecifiedMember = editor.CreateUnspecifiedMember(item);
        return new CollectionData
        {
            Id = item.Id,
            Name = item.Name,
            Value = propertyFactory.Create(property, item).Value,
            Members = PropertyUtils
                .GetCollectionMembers(property, item)
                .Select(member => ToCollectionMember(item, property, member))
                .ToList(),
            NewMembers = editor
                .GetNewMembers(item, property)
                .Select(newMember => newMember.Option)
                .ToList(),
            UnspecifiedMember =
                unspecifiedMember == null
                    ? null
                    : ToCollectionMember(item, property, unspecifiedMember),
            IsDirty = tab.IsDirty,
        };
    }

    private CollectionMember ToCollectionMember(
        ISchemaItem item,
        PropertyInfo property,
        object member
    )
    {
        string readOnlyReason = GetReadOnlyReason(item, property, member);
        List<EditorProperty> properties = GetEditor(property).GetMemberProperties(member);
        propertyFactory.AddNestedMembers(member, properties);
        return new CollectionMember(
            Id: (member as IPersistent)?.Id ?? Guid.Empty,
            Name: EditorPropertyFactory.GetMemberName(member),
            ReadOnlyReason: readOnlyReason,
            Properties: readOnlyReason == null
                ? properties
                : properties.Select(memberProperty => memberProperty.AsReadOnly()).ToList()
        );
    }
}
