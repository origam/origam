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

using System.Collections;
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
using Origam.Workbench.Services;

namespace Origam.Architect.Server.Services;

public class EditorPropertyFactory(
    IPersistenceService persistenceService,
    IDataLookupService lookupService
)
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
        if (PropertyUtils.IsCollection(property))
        {
            return CreateReadOnly(property, CollectionTypeName, value: null);
        }

        return CreateOrShowError(property, () => CreateReadable(property, instance));
    }

    private EditorProperty CreateReadable(PropertyInfo property, object instance)
    {
        string category = property.GetAttribute<CategoryAttribute>()?.Category;
        string description = property.GetAttribute<DescriptionAttribute>()?.Description;

        var context = new Context(instance);
        object value = property.GetValue(instance);
        TypeConverter converter = PropertyUtils.CreateConverter(property);
        bool isConstantValue =
            instance is DataConstant && property.Name == nameof(DataConstant.Value);
        var constant = isConstantValue ? (DataConstant)instance : null;
        bool hasStandardValues =
            constant != null
                ? constant.DataType == OrigamDataType.Boolean || constant.DataLookupId != Guid.Empty
                : converter?.GetStandardValuesSupported(context) == true;
        bool untyped = PropertyUtils.IsUntyped(property);
        bool editedAsText = untyped && hasStandardValues;
        bool stringLookup = property.PropertyType == typeof(string) && hasStandardValues;

        string propertyType = property switch
        {
            _ when editedAsText || stringLookup => LookupTypeName,
            _ when untyped => UntypedTypeName,
            _ when property.PropertyType == typeof(Color) => ColorTypeName,
            _ => ToPropertyTypeName(property),
        };

        object serializedValue = value switch
        {
            _ when constant != null && constant.DataType != OrigamDataType.Boolean =>
                constant.XmlValue,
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
            selectedOption: SelectedValue(property, value, serializedValue, propertyType, constant),
            category: category,
            description: description,
            readOnly: property.GetSetMethod() == null
        )
        {
            AllowCustomValue = constant != null && constant.DataType != OrigamDataType.Boolean,
        };
    }

    private DropDownValue SelectedValue(
        PropertyInfo property,
        object value,
        object serializedValue,
        string propertyType,
        DataConstant constant = null
    )
    {
        if (propertyType != LookupTypeName && propertyType != "enum")
        {
            return null;
        }
        if (property.PropertyType.IsEnum && value != null)
        {
            return new DropDownValue(
                Enum.GetName(property.PropertyType, value) ?? value.ToString(),
                Convert.ToInt32(value)
            );
        }
        string name =
            value is ISchemaItem item && serializedValue is not string
                ? item.Name
                : serializedValue?.ToString() ?? "";
        if (
            constant != null
            && constant.DataType != OrigamDataType.Boolean
            && constant.DataLookupId != Guid.Empty
            && value != null
        )
        {
            try
            {
                // A targeted value query; caching can otherwise prefetch the entire lookup.
                name = lookupService
                    .GetDisplayText(
                        constant.DataLookupId,
                        value,
                        useCache: false,
                        returnMessageIfNull: false,
                        transactionId: null
                    )
                    ?.ToString()
                    ?? name;
            }
            catch (Exception)
            {
                // Keep the stored value editable when its lookup is unavailable.
            }
        }
        if (property.GetCustomAttribute<ReferencePropertyAttribute>() != null && value is Guid id)
        {
            name =
                id == Guid.Empty
                    ? ""
                    : persistenceService
                        .SchemaProvider.RetrieveInstance<ISchemaItem>(
                            id,
                            useCache: true,
                            throwNotFoundException: false
                        )
                        ?.Name
                        ?? name;
        }
        return new DropDownValue(name, serializedValue);
    }

    public EditorProperty CreateBoundProperty(
        PropertyInfo property,
        Guid controlPropertyId,
        string boundFieldName
    )
    {
        return new EditorProperty(
            name: property.Name,
            controlPropertyId: controlPropertyId,
            type: FieldBindingTypeName,
            value: boundFieldName,
            selectedOption: new DropDownValue(boundFieldName ?? "", boundFieldName),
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

        string propertyType = ToPropertyTypeName(property);
        return new EditorProperty(
            name: name,
            controlPropertyId: controlPropertyId,
            type: propertyType,
            value: typedValue,
            selectedOption: SelectedValue(property, typedValue, typedValue, propertyType),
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
            selectedOption: null,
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
            selectedOption: null,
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

    public List<CollectionMember> ToCollectionMembers(IEnumerable collection)
    {
        if (collection == null)
        {
            return [];
        }

        IEnumerable<CollectionMember> members = collection
            .Cast<object>()
            .Select(ToCollectionMember);
        return collection is IDictionary
            ? members.OrderBy(member => member.Name, StringComparer.OrdinalIgnoreCase).ToList()
            : members.ToList();
    }

    private CollectionMember ToCollectionMember(object member)
    {
        List<EditorProperty> properties = PropertyUtils
            .GetVisibleProperties(member.GetType())
            .Where(PropertyUtils.CanBeEdited)
            .Select(property =>
                CreateOrShowError(property, () => CreateMemberProperty(property, member))
            )
            .ToList();
        return new CollectionMember(Name: GetMemberName(member), Properties: properties);
    }

    private EditorProperty CreateMemberProperty(PropertyInfo property, object member)
    {
        if (PropertyUtils.IsCollection(property))
        {
            return CreateReadOnly(
                property,
                CollectionTypeName,
                ToCollectionMembers((IEnumerable)property.GetValue(member))
            );
        }

        if (property.PropertyType.IsAssignableTo(typeof(ISchemaItem)))
        {
            return CreateReadOnly(
                property,
                type: "string",
                value: property.GetValue(member)?.ToString()
            );
        }

        return Create(property, member).AsReadOnly();
    }

    private static string GetMemberName(object member)
    {
        return member switch
        {
            DictionaryEntry entry => entry.Key.ToString(),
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

    public DropDownValue[] GetAvailableValues(PropertyInfo property, object instance)
    {
        var context = new Context(instance);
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
            return [];
        }

        if (property.PropertyType.IsEnum)
        {
            return Enum.GetValues(property.PropertyType)
                .Cast<object>()
                .Select(x => new DropDownValue(x.ToString(), Convert.ToInt32(x)))
                .ToArray();
        }

        TypeConverter converter = PropertyUtils.CreateConverter(property);
        if (converter == null)
        {
            return [];
        }

        TypeConverter.StandardValuesCollection values = converter.GetStandardValues(context);
        if (values == null || values.Count == 0)
        {
            return [];
        }

        return values
            .Cast<object>()
            .Select(value =>
                instance is DataConstant constant
                && property.Name == nameof(DataConstant.Value)
                && constant.DataType != OrigamDataType.Boolean
                    ? new DropDownValue(
                        converter.ConvertToString(context, CultureInfo.InvariantCulture, value)
                            ?? "",
                        new DataConstant { DataType = constant.DataType, Value = value }.XmlValue
                    )
                    : ToDropDownValue(value, converter, context)
            )
            .ToArray();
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
