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
using Origam.Architect.Server.ReturnModels;
using Origam.Architect.Server.Utils;
using Origam.DA.ObjectPersistence;
using Origam.Schema;
using Origam.Schema.EntityModel;
using Origam.Schema.MenuModel;
using Origam.Workbench.Services;

namespace Origam.Architect.Server.ArchitectLogic;

public class PropertyParser(IPersistenceService persistenceService)
{
    public object Parse(PropertyInfo property, string value, object instance)
    {
        // Before the null check, an empty color comes as null.
        if (property.PropertyType == typeof(Color))
        {
            return ParseColor(property, value);
        }

        if (value == null)
        {
            return null;
        }

        if (property.PropertyType == typeof(string))
        {
            return value;
        }

        if (
            instance is DataConstant constant
            && property.Name == nameof(DataConstant.Value)
            && constant.DataType != OrigamDataType.Boolean
        )
        {
            return value;
        }

        if (PropertyUtils.IsUntyped(property))
        {
            return ParseConvertedValue(
                property,
                value,
                instance,
                PropertyUtils.CreateConverter(property)
            );
        }

        if (
            property.PropertyType.IsAssignableTo(typeof(AbstractMenuItem))
            && !Guid.TryParse(value, out _)
            && PropertyUtils.CreateConverter(property) is MenuItemConverter converter
        )
        {
            object converted = ParseConvertedValue(property, value, instance, converter);
            return ValidateReferenceType(property, converted);
        }

        if (property.PropertyType == typeof(bool))
        {
            if (bool.TryParse(value, out var boolValue))
            {
                return boolValue;
            }

            throw MakeCouldNotParseException(property);
        }

        if (property.PropertyType == typeof(int))
        {
            if (int.TryParse(value, out var intValue))
            {
                return intValue;
            }

            throw MakeCouldNotParseException(property);
        }

        if (property.PropertyType == typeof(long))
        {
            if (long.TryParse(value, out var intValue))
            {
                return intValue;
            }

            throw MakeCouldNotParseException(property);
        }

        if (property.PropertyType == typeof(double))
        {
            if (double.TryParse(value, out var doubleValue))
            {
                return doubleValue;
            }

            throw MakeCouldNotParseException(property);
        }

        if (property.PropertyType == typeof(decimal))
        {
            if (decimal.TryParse(value, out var decimalValue))
            {
                return decimalValue;
            }

            throw MakeCouldNotParseException(property);
        }

        if (property.PropertyType.IsEnum)
        {
            if (Enum.TryParse(property.PropertyType, value, ignoreCase: true, out var enumValue))
            {
                return enumValue;
            }

            throw new Exception(
                string.Format(
                    Strings.PropertyEnumValueNotValid,
                    value,
                    property.Name,
                    string.Join(separator: ", ", Enum.GetNames(property.PropertyType))
                )
            );
        }

        if (property.PropertyType == typeof(Guid))
        {
            if (Guid.TryParse(value, out var guidValue))
            {
                return guidValue;
            }

            throw MakeCouldNotParseException(property);
        }

        if (property.PropertyType.IsAssignableTo(typeof(IPersistent)))
        {
            if (!Guid.TryParse(value, out var referenceId))
            {
                throw new Exception(
                    string.Format(
                        Strings.PropertyReferenceValueNotValid,
                        value,
                        property.Name,
                        property.PropertyType.Name
                    )
                );
            }

            IPersistent referenced =
                persistenceService.SchemaProvider.RetrieveInstance<IPersistent>(referenceId);
            return ValidateReferenceType(property, referenced);
        }

        throw new Exception(
            $"Type {property.PropertyType.Name} of property {property.Name} cannot be parsed."
        );
    }

    private static object ValidateReferenceType(PropertyInfo property, object referenced)
    {
        if (referenced != null && !property.PropertyType.IsInstanceOfType(referenced))
        {
            throw new UserOrigamException(
                string.Format(
                    Strings.PropertyReferenceTypeNotValid,
                    property.Name,
                    property.PropertyType.Name,
                    referenced.GetType().Name
                )
            );
        }

        return referenced;
    }

    // Converter-backed properties are edited in the converter's text space, invariant.
    private static object ParseConvertedValue(
        PropertyInfo property,
        string value,
        object instance,
        TypeConverter converter
    )
    {
        if (value.Length == 0)
        {
            return null;
        }

        var context = new Context(instance);
        if (converter == null || !converter.CanConvertFrom(context, typeof(string)))
        {
            if (PropertyUtils.IsUntyped(property))
            {
                return value;
            }

            throw new UserOrigamException(
                string.Format(
                    Strings.PropertyReferenceValueNotValid,
                    value,
                    property.Name,
                    property.PropertyType.Name
                )
            );
        }

        object converted;
        try
        {
            converted = converter.ConvertFrom(context, CultureInfo.InvariantCulture, value);
        }
        catch (Exception exception) when (PropertyUtils.IsRejectedValueException(exception))
        {
            throw PropertyUtils.MakeValueNotReadException(property, exception);
        }

        // A converter answers text it cannot match with null, which would clear the value.
        if (converted == null)
        {
            throw new UserOrigamException(
                string.Format(Strings.Property_ValueNotOffered, property.Name, value)
            );
        }

        return converted;
    }

    private static Color ParseColor(PropertyInfo property, string value)
    {
        string text = value?.Trim() ?? "";
        if (text.Length == 0)
        {
            // ARGB zero means no color, compared equal with what the getter returns for it.
            return Color.FromArgb(0);
        }

        if (
            text.Length != 7
            || text[0] != '#'
            || !int.TryParse(
                text.AsSpan(1),
                NumberStyles.AllowHexSpecifier,
                CultureInfo.InvariantCulture,
                out int rgb
            )
        )
        {
            throw new UserOrigamException(
                string.Format(Strings.Property_ColorNotValid, property.Name, text)
            );
        }

        return Color.FromArgb(alpha: 255, baseColor: Color.FromArgb(rgb));
    }

    private Exception MakeCouldNotParseException(PropertyInfo property)
    {
        return new Exception(
            $"Could not parse value of property {property.Name} to {property.PropertyType.Name}"
        );
    }
}
