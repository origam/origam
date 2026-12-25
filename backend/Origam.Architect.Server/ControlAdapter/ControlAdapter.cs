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
using System.Reflection;
using System.Xml;
using Origam.Architect.Server.ArchitectLogic;
using Origam.Architect.Server.Attributes;
using Origam.Architect.Server.Controls;
using Origam.Architect.Server.Models;
using Origam.Architect.Server.ReturnModels;
using Origam.Architect.Server.Services;
using Origam.Architect.Server.Services.ScreenEditor;
using Origam.Architect.Server.Services.SectionEditor;
using Origam.Architect.Server.Utils;
using Origam.Extensions;
using Origam.Schema.EntityModel;
using Origam.Schema.GuiModel;
using Origam.Workbench.Services;

namespace Origam.Architect.Server.ControlAdapter;

public class ControlAdapter(
    ControlSetItem controlSetItem,
    IControl control,
    EditorPropertyFactory propertyFactory,
    SchemaService schemaService,
    IPersistenceService persistenceService,
    PropertyParser propertyParser
)
{
    public IControl Control { get; } = control;

    [Category("(ORIGAM)")]
    [SchemaItemProperty]
    public string SchemaItemName
    {
        get => controlSetItem.Name;
        set => controlSetItem.Name = value;
    }

    [Category("(ORIGAM)")]
    [SchemaItemProperty]
    public string Roles
    {
        get => controlSetItem.Roles;
        set => controlSetItem.Roles = value;
    }

    [Category("(ORIGAM)")]
    [SchemaItemProperty]
    public string Features
    {
        get => controlSetItem.Features;
        set => controlSetItem.Features = value;
    }

    [ReadOnly(true)]
    [Category("(ORIGAM)")]
    [SchemaItemProperty]
    public string SchemaItemId => controlSetItem.Id.ToString();

    [ReadOnly(true)]
    [Category("(ORIGAM)")]
    [SchemaItemProperty]
    public string Panel => controlSetItem.ControlItem.Name;

    [Category("Behavior")]
    [Description(
        "If set to true, client will attempt to send save request after each change, if there are no errors."
    )]
    [SchemaItemProperty]
    public bool RequestSaveAfterChange
    {
        get => controlSetItem.RequestSaveAfterChange;
        set => controlSetItem.RequestSaveAfterChange = value;
    }

    [Category("Multi Column Adapter Field")]
    [TypeConverter(typeof(DataConstantConverter))]
    [SchemaItemProperty]
    public DataConstant MappingCondition
    {
        get =>
            persistenceService.SchemaProvider.RetrieveInstance<DataConstant>(
                controlSetItem.MultiColumnAdapterFieldCondition
            );
        set => controlSetItem.MultiColumnAdapterFieldCondition = value?.Id ?? Guid.Empty;
    }

    private IEnumerable<PropertyInfo> GetSchemaItemProperties()
    {
        return GetType()
            .GetProperties()
            .Where(propertyInfo =>
            {
                var attr = propertyInfo.GetCustomAttribute<SchemaItemPropertyAttribute>();
                if (attr == null)
                {
                    return false;
                }
                if (propertyInfo.Name == nameof(RequestSaveAfterChange))
                {
                    return controlSetItem.ControlItem.RequestSaveAfterChangeAllowed;
                }
                if (propertyInfo.Name == nameof(MappingCondition))
                {
                    return controlSetItem.ParentItem is ControlSetItem parentItem
                        && parentItem.ControlItem.Name
                            == GuiHelper.CONTROL_NAME_MULTICOLUMNADAPTERFIELD;
                }
                if (propertyInfo.Name == nameof(Panel))
                {
                    return controlSetItem.ControlItem.IsComplexType;
                }

                return true;
            });
    }

    public bool UpdateProperties(ChangesModel changes)
    {
        bool changesMade = false;
        foreach (var propertyChange in changes.Changes)
        {
            PropertyInfo schemaItemProperty = GetSchemaItemProperties()
                .FirstOrDefault(x => x.Name == propertyChange.Name);
            if (schemaItemProperty != null)
            {
                object parsedValue = propertyParser.Parse(
                    schemaItemProperty,
                    propertyChange.Value,
                    instance: this
                );
                object oldValue = schemaItemProperty.GetValue(this);
                PropertyUtils.SetValue(schemaItemProperty, this, parsedValue);
                if (!Equals(oldValue, schemaItemProperty.GetValue(this)))
                {
                    changesMade = true;
                }

                continue;
            }

            if (
                !propertyChange.ControlPropertyId.HasValue
                && IsSchemaItemProperty(propertyChange.Name)
            )
            {
                continue;
            }

            Guid controlPropertyId = propertyChange.ControlPropertyId
                ?? FindPropertyItem(propertyChange.Name).Id;
            PropertyBindingInfo bindingInfo = controlSetItem
                .ChildItems.OfType<PropertyBindingInfo>()
                .FirstOrDefault(item => item.ControlPropertyId == controlPropertyId);
            if (bindingInfo != null)
            {
                string newValue = string.IsNullOrEmpty(propertyChange.Value)
                    ? null
                    : propertyChange.Value;
                string currentValue = bindingInfo.IsDeleted ? null : bindingInfo.Value;
                if (currentValue != newValue)
                {
                    changesMade = true;
                }

                bindingInfo.IsDeleted = newValue == null;
                if (newValue == null)
                {
                    continue;
                }

                bindingInfo.Value = newValue;
                bindingInfo.DesignDataSetPath = GetDesignDataSetPath(newValue);
                continue;
            }

            if (
                IsDefaultBindableProperty(propertyChange.Name)
                && !string.IsNullOrEmpty(propertyChange.Value)
            )
            {
                PropertyBindingInfo newBinding = controlSetItem.NewItem<PropertyBindingInfo>(
                    schemaService.ActiveSchemaExtensionId,
                    group: null
                );
                newBinding.ControlPropertyItem = FindPropertyItem(propertyChange.Name);
                newBinding.Name = propertyChange.Name;
                newBinding.Value = propertyChange.Value;
                newBinding.DesignDataSetPath = GetDesignDataSetPath(propertyChange.Value);
                changesMade = true;
                continue;
            }

            PropertyValueItem valueItem = controlSetItem
                .ChildItems.OfType<PropertyValueItem>()
                .FirstOrDefault(item => item.ControlPropertyId == controlPropertyId);

            if (valueItem == null)
            {
                // The PropertyValueItem was not found, that is ok. Not found means it had
                // the default value before we started editing. We have to create it.
                valueItem = controlSetItem.NewItem<PropertyValueItem>(
                    schemaService.ActiveSchemaExtensionId,
                    group: null
                );
                valueItem.ControlPropertyId = controlPropertyId;
                valueItem.Name = propertyChange.Name;
            }

            if (valueItem.Value != propertyChange.Value)
            {
                changesMade = true;
            }

            valueItem.Value = propertyChange.Value;
        }

        return changesMade;
    }

    public List<EditorProperty> GetEditorProperties()
    {
        IEnumerable<EditorProperty> properties = Control
            .GetType()
            .GetProperties()
            .Where(property => property.GetAttribute<NotAModelPropertyAttribute>() == null)
            .Select(property =>
            {
                PropertyBindingInfo bindingInfo = controlSetItem
                    .ChildItems.OfType<PropertyBindingInfo>()
                    .FirstOrDefault(item =>
                        !item.IsDeleted && item.ControlPropertyItem.Name == property.Name
                    );
                if (bindingInfo != null)
                {
                    return propertyFactory.CreateBoundProperty(
                        property,
                        bindingInfo.ControlPropertyId,
                        bindingInfo.Value
                    );
                }

                if (IsDefaultBindableProperty(property.Name))
                {
                    return propertyFactory.CreateBoundProperty(
                        property,
                        FindPropertyItem(property.Name).Id,
                        boundFieldName: null
                    );
                }

                PropertyValueItem valueItem = controlSetItem
                    .ChildItems.OfType<PropertyValueItem>()
                    .FirstOrDefault(item => item.ControlPropertyItem.Name == property.Name);
                if (valueItem != null)
                {
                    return propertyFactory.Create(
                        property,
                        valueItem.ControlPropertyId,
                        valueItem.TypedValue
                    );
                }

                // So the PropertyValueItem does not exist in the xml that means the property has the default value
                ControlPropertyItem controlPropertyItem = controlSetItem
                    .ControlItem.ChildItems.OfType<ControlPropertyItem>()
                    .FirstOrDefault(x => x.Name == property.Name);
                if (controlPropertyItem == null)
                {
                    throw new Exception(
                        $"Cannot find {nameof(ControlPropertyItem)} for property {property.Name} of the control {Control.GetType()}"
                    );
                }

                object defaultValue = controlPropertyItem.SystemType.IsValueType
                    ? Activator.CreateInstance(controlPropertyItem.SystemType)
                    : null;
                return propertyFactory.Create(property, controlPropertyItem.Id, defaultValue);
            });
        var schemaItemProperties = GetSchemaItemProperties()
            .Select(property => propertyFactory.Create(property, this));
        return properties.Concat(GetPluginProperties()).Concat(schemaItemProperties).ToList();
    }

    public DropDownValue[] GetDropDownValues(string propertyName)
    {
        EditorProperty editorProperty = GetEditorProperties()
            .First(property => property.Name == propertyName);
        if (
            editorProperty.Type == "fieldBinding"
            && controlSetItem.RootItem is PanelControlSet section
        )
        {
            return ScreenSectionBindings.GetFieldDropDownValues(section);
        }
        if (propertyName == "DataMember" && controlSetItem.RootItem is FormControlSet screen)
        {
            string currentValue = editorProperty.Value as string ?? "";
            return ScreenDataMembers
                .GetDataMembers(screen)
                .Append(currentValue)
                .Prepend("")
                .Distinct()
                .Select(path => new DropDownValue(path, path))
                .ToArray();
        }
        PropertyInfo controlProperty = Control
            .GetType()
            .GetProperties()
            .FirstOrDefault(property =>
                property.Name == propertyName
                || property.GetCustomAttribute<ReferencePropertyAttribute>()?.Name == propertyName
            );
        if (controlProperty != null)
        {
            return propertyFactory.GetAvailableValues(controlProperty, instance: null);
        }
        PropertyInfo schemaProperty = GetSchemaItemProperties()
            .First(property => property.Name == propertyName);
        return propertyFactory.GetAvailableValues(schemaProperty, this);
    }

    private IEnumerable<EditorProperty> GetPluginProperties()
    {
        if (controlSetItem.ControlItem.Ancestors.Count == 0)
        {
            return [];
        }

        return controlSetItem
            .ControlItem.ChildItemsByType<ControlPropertyItem>(ControlPropertyItem.CategoryConst)
            .Where(propertyItem => Control.GetType().GetProperty(propertyItem.Name) == null)
            .Select(propertyItem =>
            {
                PropertyValueItem valueItem = controlSetItem
                    .ChildItems.OfType<PropertyValueItem>()
                    .FirstOrDefault(item => item.ControlPropertyId == propertyItem.Id);
                object defaultValue = propertyItem.SystemType.IsValueType
                    ? Activator.CreateInstance(propertyItem.SystemType)
                    : null;
                return propertyFactory.Create(propertyItem, valueItem?.TypedValue ?? defaultValue);
            });
    }

    private bool IsSchemaItemProperty(string propertyName)
    {
        return GetType()
                .GetProperty(propertyName)
                ?.GetCustomAttribute<SchemaItemPropertyAttribute>() != null;
    }

    private bool IsDefaultBindableProperty(string propertyName)
    {
        return Control is IAsControl asControl && asControl.DefaultBindableProperty == propertyName;
    }

    private string GetDesignDataSetPath(string fieldName)
    {
        IDataEntity dataEntity = (controlSetItem.RootItem as PanelControlSet)?.DataEntity;
        return dataEntity == null ? null : dataEntity.Name + "." + fieldName;
    }

    private ControlPropertyItem FindPropertyItem(string propertyName)
    {
        string controlPropertyName = Control
            .GetType()
            .GetProperties()
            .FirstOrDefault(property =>
                property.GetAttribute<ReferencePropertyAttribute>()?.Name == propertyName
            )
            ?.Name
            ?? propertyName;
        List<ControlPropertyItem> propertyItems = controlSetItem
            .ControlItem.ChildItemsByType<ControlPropertyItem>(ControlPropertyItem.CategoryConst)
            .ToList();
        return propertyItems.FirstOrDefault(x => x.Name == controlPropertyName)
            ?? throw new UserOrigamException(
                string.Format(
                    Strings.ControlAdapter_PropertyNotFound,
                    propertyName,
                    controlSetItem.ControlItem.Name,
                    string.Join(
                        separator: ", ",
                        propertyItems.Select(item => item.Name).OrderBy(name => name)
                    )
                )
            );
    }

    public void InitializeProperties(int top, int left, int? height = null, int? width = null)
    {
        Control.Initialize(controlSetItem);
        Type type = Control.GetType();
        foreach (var property in type.GetProperties())
        {
            if (property.GetAttribute<NotAModelPropertyAttribute>() != null)
            {
                continue;
            }
            var propertyValueItem = controlSetItem.NewItem<PropertyValueItem>(
                schemaService.ActiveSchemaExtensionId,
                group: null
            );
            propertyValueItem.ControlPropertyItem = FindPropertyItem(property.Name);
            propertyValueItem.Name = property.Name;
            propertyValueItem.Value = GetInitialValue(property, top, left, height, width);
        }
    }

    private string GetInitialValue(
        PropertyInfo property,
        int top,
        int left,
        int? height,
        int? width
    )
    {
        if (property.PropertyType == typeof(int))
        {
            switch (property.Name)
            {
                case "Top":
                    return XmlConvert.ToString(top);
                case "Left":
                    return XmlConvert.ToString(left);
                case "Height" when height.HasValue:
                    return XmlConvert.ToString(height.Value);
                case "Width" when width.HasValue:
                    return XmlConvert.ToString(width.Value);
            }
        }

        return property.GetValue(Control) switch
        {
            null => null,
            int number => XmlConvert.ToString(number),
            bool flag => XmlConvert.ToString(flag),
            Guid id => XmlConvert.ToString(id),
            Enum choice => Convert.ToInt32(choice).ToString(),
            var other => other.ToString(),
        };
    }
}

[AttributeUsage(AttributeTargets.Property)]
public class SchemaItemPropertyAttribute : Attribute;
