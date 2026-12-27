#region license
/*
Copyright 2005 - 2025 Advantage Solutions, s. r. o.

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

using System.ComponentModel;
using System.Drawing;
using System.Globalization;
using System.Reflection;
using Origam.Architect.Server.Attributes;
using Origam.Architect.Server.ReturnModels;
using Origam.Architect.Server.Utils;
using Origam.DA.ObjectPersistence;
using Origam.Extensions;
using Origam.Schema;
using Origam.Schema.EntityModel;
using Origam.Schema.GuiModel;
using Origam.Schema.MenuModel;

namespace Origam.Architect.Server.Services;

public class EditorPropertyFactory
{
    // Spelling kept as is, the frontend expects this exact name.
    private const string LookupTypeName = "looukup";
    private const string UntypedTypeName = "untyped";
    private const string FieldBindingTypeName = "fieldBinding";
    private const string ColorTypeName = "color";
    private const string CollectionTypeName = "collection";

    public EditorProperty CreateIfMarkedAsEditable(PropertyInfo property, ISchemaItem item)
    {
        if (!PropertyUtils.CanBeEdited(property))
        {
            return null;
        }

        return Create(property, item);
    }

    public EditorProperty Create(PropertyInfo property, object instance)
    {
        return CreateOrShowError(property, () =>
            PropertyUtils.IsCollection(property)
                ? CreateCollection(property, instance)
                : CreateReadable(property, instance)
        );
    }

    private static EditorProperty CreateCollection(PropertyInfo property, object instance)
    {
        IEnumerable<string> memberNames = PropertyUtils
            .GetCollectionMembers(property, instance)
            .Select(GetMemberName);
        return CreateReadOnly(
            property,
            CollectionTypeName,
            value: string.Join(separator: ", ", memberNames)
        );
    }

    private EditorProperty CreateReadable(PropertyInfo property, object instance)
    {
        string category = property.GetAttribute<CategoryAttribute>()?.Category;
        string description = property.GetAttribute<DescriptionAttribute>()?.Description;

        var context = new Context(instance);
        object value = property.GetValue(instance);
        DropDownValue[] dropDownValues;
        TypeConverter converter = null;
        string dropDownError = null;
        try
        {
            (dropDownValues, converter) = GetAvailableValues(property, context);
        }
        catch (Exception exception)
        {
            dropDownValues = value switch
            {
                ISchemaItem currentItem => [new DropDownValue(currentItem.Name, currentItem.Id)],
                string currentText => [new DropDownValue(currentText, currentText)],
                _ => [],
            };
            dropDownError = exception.GetMessageWithCauses();
        }

        bool untyped = PropertyUtils.IsUntyped(property);
        // An untyped property is edited in its converter's text space.
        bool editedAsText = untyped && converter != null && dropDownValues.Length > 0;
        bool stringLookup = property.PropertyType == typeof(string) && dropDownValues.Length > 0;

        string propertyType = property switch
        {
            _ when editedAsText || stringLookup => LookupTypeName,
            _ when untyped => UntypedTypeName,
            _ when property.PropertyType == typeof(Color) => ColorTypeName,
            _ => ToPropertyTypeName(property),
        };

        object serializedValue = value switch
        {
            _ when editedAsText => converter.ConvertToString(
                context,
                CultureInfo.InvariantCulture,
                value
            ),
            AbstractMenuItem menuItem when converter is MenuItemConverter => menuItem.Path,
            _ => ToSerializableValue(value, property, instance),
        };

        return new EditorProperty(
            name: property.Name,
            controlPropertyId: null,
            type: propertyType,
            value: serializedValue,
            dropDownValues: dropDownValues,
            category: category,
            description: description,
            readOnly: property.GetSetMethod() == null
        )
        {
            DropDownError = dropDownError,
        };
    }

    public EditorProperty CreateBoundProperty(
        PropertyInfo property,
        Guid controlPropertyId,
        string boundFieldName,
        DropDownValue[] dropDownValues
    )
    {
        return new EditorProperty(
            name: property.Name,
            controlPropertyId: controlPropertyId,
            type: FieldBindingTypeName,
            value: boundFieldName,
            dropDownValues: dropDownValues,
            category: "Data",
            description: "The data bindings for the control.",
            readOnly: property.GetSetMethod() == null
        );
    }

    public EditorProperty Create(PropertyInfo property, Guid controlPropertyId, object typedValue)
    {
        string category = property.GetAttribute<CategoryAttribute>()?.Category;
        string description = property.GetAttribute<DescriptionAttribute>()?.Description;

        string name = property.GetCustomAttribute<ReferencePropertyAttribute>()?.Name
            ?? property.Name;

        return new EditorProperty(
            name: name,
            controlPropertyId: controlPropertyId,
            type: ToPropertyTypeName(property),
            value: typedValue,
            dropDownValues: GetAvailableValues(property, new Context(instance: null)).Values,
            category: category,
            description: description,
            readOnly: property.GetSetMethod() == null
        );
    }

    public EditorProperty Create(ControlPropertyItem propertyItem, object typedValue)
    {
        string type = propertyItem.PropertyType switch
        {
            ControlPropertyValueType.Integer => "integer",
            ControlPropertyValueType.Boolean => "boolean",
            _ => "string",
        };
        return new EditorProperty(
            name: propertyItem.Name,
            controlPropertyId: propertyItem.Id,
            type: type,
            value: typedValue,
            dropDownValues: [],
            category: "Data",
            description: null,
            readOnly: false
        );
    }

    private object ToSerializableValue(object value, PropertyInfo property, object instance)
    {
        // Shown in the XML format PropertyUtils.SetValue reads, a JSON number would lose it.
        if (instance is DataConstant dataConstant && property.Name == nameof(DataConstant.Value))
        {
            return dataConstant.XmlValue;
        }
        if (value is Color color)
        {
            return ToColorText(color);
        }
        if (value is ISchemaItem schemaItem && property.GetSetMethod() == null)
        {
            return schemaItem.ToString();
        }
        if (value is IPersistent persistentObject)
        {
            return persistentObject.Id;
        }

        return value;
    }

    private static EditorProperty CreateReadOnly(PropertyInfo property, string type, object value)
    {
        return new EditorProperty(
            name: property.Name,
            controlPropertyId: null,
            type: type,
            value: value,
            dropDownValues: [],
            category: property.GetAttribute<CategoryAttribute>()?.Category,
            description: property.GetAttribute<DescriptionAttribute>()?.Description,
            readOnly: true
        );
    }

    private static EditorProperty CreateOrShowError(
        PropertyInfo property,
        Func<EditorProperty> create
    )
    {
        try
        {
            return create();
        }
        catch (Exception exception)
        {
            string message = exception.GetMessageWithCauses();
            EditorProperty editorProperty = CreateReadOnly(
                property,
                type: "string",
                value: message
            );
            editorProperty.Errors = [message];
            return editorProperty;
        }
    }

    public List<EditorProperty> CreateReadOnlyProperties(object member)
    {
        return PropertyUtils
            .GetVisibleProperties(member.GetType())
            .Where(PropertyUtils.CanBeEdited)
            .Select(property => Create(property, member).AsReadOnly())
            .ToList();
    }

    public List<EditorProperty> CreateAncestorProperties(
        SchemaItemAncestor ancestor,
        IEnumerable<ISchemaItem> offeredItems
    )
    {
        return
        [
            CreateAncestorProperty(ancestor, offeredItems),
            .. CreateReadOnlyProperties(ancestor)
                .Where(property => property.Name != nameof(SchemaItemAncestor.Ancestor)),
        ];
    }

    private static EditorProperty CreateAncestorProperty(
        SchemaItemAncestor ancestor,
        IEnumerable<ISchemaItem> offeredItems
    )
    {
        string error = new NotNullModelElementRuleAttribute()
            .CheckRule(ancestor, nameof(SchemaItemAncestor.Ancestor))
            ?.Message;
        ISchemaItem currentItem = ancestor.Ancestor;
        return new EditorProperty(
            name: nameof(SchemaItemAncestor.Ancestor),
            controlPropertyId: null,
            type: LookupTypeName,
            value: currentItem?.Id,
            dropDownValues: offeredItems
                .Append(currentItem)
                .Where(item => item != null)
                .DistinctBy(item => item.Id)
                .Select(item => new DropDownValue(item.Name, item.Id))
                .ToArray(),
            category: null,
            description: null,
            readOnly: false
        )
        {
            Errors = error == null ? null : [error],
        };
    }

    public static string GetMemberName(object member)
    {
        return member switch
        {
            ISchemaItem { Name: null or "" } unnamedItem => unnamedItem.ModelDescription()
                ?? unnamedItem.ItemType,
            ISchemaItem schemaItem => schemaItem.Name,
            _ => member.ToString(),
        };
    }

    // ARGB zero means no color.
    private static string ToColorText(Color color)
    {
        if (color.ToArgb() == 0)
        {
            return "";
        }

        // Lower case as the browser color picker reports it.
        return $"#{color.R:x2}{color.G:x2}{color.B:x2}";
    }

    private (DropDownValue[] Values, TypeConverter Converter) GetAvailableValues(
        PropertyInfo property,
        ITypeDescriptorContext context
    )
    {
        bool isReferenceProperty =
            property.GetCustomAttribute<ReferencePropertyAttribute>() != null;
        if (
            !isReferenceProperty
            && (
                property.PropertyType == typeof(Guid)
                || property.PropertyType == typeof(int)
                || property.PropertyType == typeof(long)
                || property.PropertyType == typeof(decimal)
                || property.PropertyType == typeof(double)
                || property.PropertyType == typeof(float)
                || property.PropertyType == typeof(bool)
            )
        )
        {
            return ([], null);
        }

        if (property.PropertyType.IsEnum)
        {
            return (
                Enum.GetValues(property.PropertyType)
                    .Cast<object>()
                    .Select(x => new DropDownValue(x.ToString(), (int)x))
                    .ToArray(),
                null
            );
        }

        TypeConverter converter = PropertyUtils.CreateConverter(property);
        if (converter == null)
        {
            return ([], null);
        }

        TypeConverter.StandardValuesCollection values = converter.GetStandardValues(context);
        if (values == null || values.Count == 0)
        {
            return ([], converter);
        }

        return (
            values
                .Cast<object>()
                .Select(value => ToDropDownValue(value, converter, context))
                .ToArray(),
            converter
        );
    }

    // Plain values are identified by their display text.
    private static DropDownValue ToDropDownValue(
        object value,
        TypeConverter converter,
        ITypeDescriptorContext context
    )
    {
        if (value is ISchemaItem schemaItem)
        {
            return new DropDownValue(schemaItem.Name, schemaItem.Id);
        }
        if (value == null)
        {
            return new DropDownValue(Name: "", Value: null);
        }
        string text = converter.ConvertToString(context, CultureInfo.InvariantCulture, value) ?? "";
        return new DropDownValue(text, text);
    }

    private string ToPropertyTypeName(PropertyInfo property)
    {
        Type type = property.PropertyType;
        if (type == typeof(bool))
        {
            return "boolean";
        }

        if (type.IsEnum)
        {
            return "enum";
        }

        if (type == typeof(int) || type == typeof(long))
        {
            return "integer";
        }

        if (type == typeof(decimal) || type == typeof(double) || type == typeof(float))
        {
            return "float";
        }

        bool isReferenceProperty =
            property.GetCustomAttribute<ReferencePropertyAttribute>() != null;
        if (isReferenceProperty || type.IsAssignableTo(typeof(ISchemaItem)))
        {
            return property.GetSetMethod() == null ? "string" : LookupTypeName;
        }

        return "string";
    }
}
