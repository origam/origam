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
using Origam.Architect.Server.ControlAdapter;
using Origam.Architect.Server.Models;
using Origam.Architect.Server.ReturnModels;
using Origam.Architect.Server.Services.CollectionEditor;
using Origam.Architect.Server.Utils;
using Origam.Extensions;
using Origam.Schema;
using Origam.Schema.EntityModel;
using Origam.Schema.GuiModel;
using Origam.Workbench.Services;

namespace Origam.Architect.Server.Services;

public class DropDownService(
    EditorPropertyFactory propertyFactory,
    ControlAdapterFactory adapterFactory,
    TabService tabService,
    SchemaService schemaService,
    IPersistenceService persistenceService,
    CollectionEditorService collectionService
)
{
    public DropDownOptions GetValues(DropDownModel input)
    {
        try
        {
            DropDownValue[] values = input.Source switch
            {
                DropDownSource.Property when input.CollectionName != null =>
                    collectionService.GetDropDownValues(input),
                DropDownSource.Property => GetPropertyValues(
                    tabService.OpenDefaultTab(input.SchemaItemId.Value).Item,
                    input.PropertyName,
                    input.ControlSetItemId
                ),
                DropDownSource.DataStructures => GetItems(
                    schemaService.GetProvider<DataStructureSchemaItemProvider>()
                ),
                DropDownSource.DataSources => GetDataSources(input.SchemaItemId.Value),
                DropDownSource.RuleSets => GetRuleSets(input.SchemaItemId.Value),
                _ => throw new ArgumentOutOfRangeException(nameof(input)),
            };
            return new DropDownOptions(values);
        }
        catch (Exception exception)
        {
            return new DropDownOptions([], exception.GetMessageWithCauses());
        }
    }

    private static DropDownValue[] GetItems(
        ISchemaItemProvider provider,
        object emptyValue = null
    ) =>
        provider
            .ChildItems.Where(item => !item.IsDeleted)
            .Select(item => new DropDownValue(item.Name, item.Id))
            .OrderBy(item => item.Name)
            .Prepend(new DropDownValue(Name: "", emptyValue))
            .ToArray();

    private DropDownValue[] GetDataSources(Guid schemaItemId)
    {
        ISchemaItem item = tabService.OpenDefaultTab(schemaItemId).Item;
        ISchemaItemProvider provider = item switch
        {
            PanelControlSet => schemaService.GetProvider<EntityModelSchemaItemProvider>(),
            FormControlSet => schemaService.GetProvider<DataStructureSchemaItemProvider>(),
            _ => throw new ArgumentOutOfRangeException(nameof(schemaItemId)),
        };
        return GetItems(provider, Guid.Empty);
    }

    private DropDownValue[] GetRuleSets(Guid dataStructureId)
    {
        var structure = tabService
            .GetOpenTabs()
            .Select(tab => tab.Item)
            .OfType<DataStructure>()
            .FirstOrDefault(item => item.Id == dataStructureId)
            ?? persistenceService.SchemaListProvider.RetrieveInstance<DataStructure>(
                dataStructureId
            );
        return structure
            .ChildItemsByType<DataStructureRuleSet>(DataStructureRuleSet.CategoryConst)
            .Where(item => !item.IsDeleted)
            .Select(item => new DropDownValue(item.Name, item.Id))
            .OrderBy(item => item.Name)
            .Prepend(new DropDownValue(Name: "", Value: null))
            .ToArray();
    }

    private DropDownValue[] GetPropertyValues(
        ISchemaItem item,
        string propertyName,
        Guid? controlSetItemId
    )
    {
        if (controlSetItemId is { } controlId)
        {
            var control = item.GetChildByIdRecursive(controlId) as ControlSetItem;
            if (control == null || control.IsDeleted)
            {
                throw new UserOrigamException(
                    string.Format(Strings.DesignerEditor_ChildNotFound, controlId, item.Id)
                );
            }
            return adapterFactory.Create(control).GetDropDownValues(propertyName);
        }
        PropertyInfo property = PropertyUtils
            .GetVisibleProperties(item.GetType())
            .First(property =>
                property.Name == propertyName && PropertyUtils.CanBeEdited(property)
            );
        return propertyFactory.GetAvailableValues(property, item);
    }
}
