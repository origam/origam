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

using System.Collections.Concurrent;
using System.Reflection;
using Origam.Architect.Server.ArchitectLogic;
using Origam.Architect.Server.Exceptions;
using Origam.Architect.Server.Models;
using Origam.Architect.Server.Services.Xslt;
using Origam.Architect.Server.Utils;
using Origam.DA.ObjectPersistence;
using Origam.OrigamEngine.ModelTransfer;
using Origam.Schema;
using Origam.Schema.EntityModel;
using Origam.Schema.GuiModel;
using Origam.Schema.RuleModel;
using Origam.UI;
using Origam.Workbench.Services;

namespace Origam.Architect.Server.Services;

public class TabService(
    SchemaService schemaService,
    IPersistenceService persistenceService,
    PropertyParser propertyParser,
    GitNodeStatusService gitNodeStatusService,
    SchemaNodeRetriever schemaNodeRetriever
)
{
    private readonly IPersistenceProvider persistenceProvider = persistenceService.SchemaProvider;

    private readonly ConcurrentDictionary<TabId, TabData> tabSchemaItems = new();

    public TabData OpenTabWithNewItem(string parentId, string fullTypeName)
    {
        ISchemaItem result = CreateItem(GetParentItemFactory(parentId), fullTypeName);

        if (result is FormControlSet formControlSet)
        {
            var rootControl = formControlSet.NewItem<ControlSetItem>(
                schemaService.ActiveSchemaExtensionId,
                group: null
            );
            ControlItem controlItem = GetControlByType("Origam.Gui.Win.AsForm");
            SetControlItem(rootControl, controlItem);
            rootControl.GetProperty("Height").Value = "500";
            rootControl.GetProperty("Width").Value = "500";
            rootControl.GetProperty("Top").Value = "15";
            rootControl.GetProperty("Left").Value = "15";
        }
        else if (result is PanelControlSet panelControlSet)
        {
            var rootControl = panelControlSet.NewItem<ControlSetItem>(
                schemaService.ActiveSchemaExtensionId,
                group: null
            );
            ControlItem controlItem = GetControlByType("Origam.Gui.Win.AsPanel");
            SetControlItem(rootControl, controlItem);
            rootControl.GetProperty("Height").Value = "500";
            rootControl.GetProperty("Width").Value = "500";
            rootControl.GetProperty("Top").Value = "15";
            rootControl.GetProperty("Left").Value = "15";
        }
        else if (result is XslTransformation transformation)
        {
            transformation.TextStore = XslTemplates.Transformation;
        }
        else if (result is XslRule rule)
        {
            rule.Xsl = XslTemplates.Rule;
        }

        return tabSchemaItems.GetOrAdd(TabId.Default(result.Id), id => new TabData(result, id));
    }

    public ISchemaItem CreateItem(ISchemaItemFactory factory, string fullTypeName)
    {
        Type newItemType = ResolveNewItemType(factory, fullTypeName);
        return (ISchemaItem)
            factory
                .GetType()
                .GetMethod("NewItem")!
                .MakeGenericMethod(newItemType)
                .Invoke(factory, new object[] { schemaService.ActiveSchemaExtensionId, null });
    }

    private static Type ResolveNewItemType(ISchemaItemFactory factory, string typeNameOrCaption)
    {
        Type[] newItemTypes = factory.NewItemTypes ?? [];
        Type matchedType = newItemTypes.FirstOrDefault(type =>
            type.FullName == typeNameOrCaption
            || string.Equals(
                type.SchemaItemDescription()?.Name,
                typeNameOrCaption,
                StringComparison.OrdinalIgnoreCase
            )
        );
        if (matchedType != null)
        {
            return matchedType;
        }

        if (typeNameOrCaption != null && typeNameOrCaption.Contains('.'))
        {
            return Reflector.GetTypeByName(typeNameOrCaption);
        }

        throw new Exception(
            string.Format(
                Strings.NewItemTypeNotFound,
                typeNameOrCaption,
                string.Join(
                    separator: ", ",
                    newItemTypes.Select(type => type.SchemaItemDescription()?.Name ?? type.Name)
                )
            )
        );
    }

    private ISchemaItemFactory GetParentItemFactory(string parentId)
    {
        if (Guid.TryParse(parentId, out Guid parentGuid))
        {
            if (
                tabSchemaItems.TryGetValue(TabId.Default(parentGuid), out TabData tabData)
                && tabData.Item is ISchemaItemFactory unsavedParentFactory
            )
            {
                return unsavedParentFactory;
            }

            return (ISchemaItemFactory)schemaNodeRetriever.Retrieve<IBrowserNode2>(parentGuid);
        }

        ISchemaItemProvider provider = schemaService.Providers.FirstOrDefault(provider =>
            provider.GetType().FullName == parentId
        );
        if (provider == null)
        {
            throw new Exception("Unable to find schema item provider " + parentId);
        }
        return provider;
    }

    private void SetControlItem(ControlSetItem controlSetItem, ControlItem controlItem)
    {
        controlSetItem.ControlItem = controlItem;
        List<ControlPropertyItem> controlProperties =
            controlItem.ChildItemsByType<ControlPropertyItem>(ControlPropertyItem.CategoryConst);

        foreach (ControlPropertyItem controlProperty in controlProperties)
        {
            PropertyValueItem valueItem = controlSetItem.NewItem<PropertyValueItem>(
                schemaService.ActiveSchemaExtensionId,
                group: null
            );
            valueItem.ControlPropertyItem = controlProperty;
            valueItem.Name = controlProperty.Name;
        }
    }

    public ControlItem GetControlByType(string fullTypeName)
    {
        var items = schemaService
            .GetProvider<UserControlSchemaItemProvider>()
            .ChildItems.OfType<ControlItem>();
        foreach (ControlItem item in items)
        {
            // When we decide to implement the plugin support we have to extend this method.
            // The original is here should look here for more
            // https://github.com/origam/origam/blob/b5f3cc1dfe853de4082e41c594eb8f6c59451a9c/backend/Origam.Gui.Designer/ControlSetEditor.cs#L940

            if (item.ControlType == fullTypeName)
            {
                return item;
            }
        }

        return null;
    }

    public void PersistItem(TabData tabData)
    {
        ISchemaItem persistTarget = tabData.Item;
        while (persistTarget.ParentItem != null && !persistTarget.ParentItem.IsPersisted)
        {
            persistTarget = persistTarget.ParentItem;
        }

        SchemaItemRules.Check(persistTarget);
        try
        {
            persistenceProvider.BeginTransaction();
            persistTarget.Persist();
            tabData.IsDirty = false;
            tabData.IsStale = false;
        }
        finally
        {
            persistenceProvider.EndTransaction();
            gitNodeStatusService.ClearCache();
            InvalidateTabsInRoot(persistTarget.RootItem, tabData.Id);
        }
    }

    public bool CanPersist(ISchemaItem item)
    {
        return item is not AbstractControlSet controlSet || controlSet.DataSourceId != Guid.Empty;
    }

    public TabData OpenDefaultTab(Guid schemaItemId)
    {
        return tabSchemaItems.GetOrAdd(TabId.Default(schemaItemId), tabId => new TabData(
            RetrieveSchemaItem(tabId.SchemaItemId),
            tabId
        ));
    }

    public TabData OpenDocumentationTab(Guid schemaItemId)
    {
        return tabSchemaItems.GetOrAdd(TabId.Documentation(schemaItemId), tabId => new TabData(
            RetrieveSchemaItem(tabId.SchemaItemId),
            tabId
        ));
    }

    private ISchemaItem RetrieveSchemaItem(Guid schemaItemId)
    {
        ISchemaItem item = schemaNodeRetriever.Retrieve<ISchemaItem>(
            schemaItemId,
            useCache: false,
            throwNotFoundException: false
        );
        if (item == null)
        {
            throw new SchemaItemNotFoundException(schemaItemId);
        }

        return item;
    }

    public void CloseTab(TabId tabId)
    {
        bool success = tabSchemaItems.TryRemove(tabId, out TabData removedData);
        if (!success)
        {
            return;
        }

        ISchemaItem removedItem = removedData.Item;
        if (removedItem.IsPersisted)
        {
            // in case we edited some of the children we invalidate their cache
            removedItem.InvalidateChildrenPersistenceCache();
            removedItem.ClearCache();
        }
        else
        {
            ISchemaItemProvider provider = removedItem.ParentItem ?? removedItem.RootProvider;
            if (provider != null)
            {
                if (provider.ChildItems.Contains(removedItem))
                {
                    provider.ChildItems.Remove(removedItem);
                }
            }
        }
    }

    public void CloseAllTabs()
    {
        foreach (TabId tabId in tabSchemaItems.Keys.ToList())
        {
            CloseTab(tabId);
        }
    }

    public TabData ChangesToTabData(ChangesModel input)
    {
        TabData tab = OpenDefaultTab(input.SchemaItemId);
        ApplyChanges(tab, tab.Item, input.Changes);
        return tab;
    }

    public void ApplyChanges(TabData tab, IPersistent item, List<PropertyChange> changes)
    {
        tab.RememberSavedState(item);
        PropertyInfo[] properties = item.GetType().GetProperties();
        foreach (var change in changes)
        {
            PropertyInfo propertyToChange = properties.FirstOrDefault(prop =>
                prop.Name == change.Name
            );

            if (propertyToChange == null)
            {
                throw new Exception(
                    $"Property {change.Name} not found on type {item.GetType().Name}"
                );
            }

            object newValue = propertyParser.Parse(propertyToChange, change.Value, item);
            // A setter may have side effects, e.g. a formatting rule renames itself.
            if (!Equals(propertyToChange.GetValue(item), newValue))
            {
                PropertyUtils.SetValue(propertyToChange, item, newValue);
            }
        }
    }

    public IEnumerable<TabData> GetOpenTabs()
    {
        return tabSchemaItems.Values.OrderBy(x => x.OpenedAt);
    }

    public void InvalidateTabsInRoot(ISchemaItem changedRootItem, TabId changedByTabId)
    {
        if (changedRootItem == null)
        {
            return;
        }

        foreach (KeyValuePair<TabId, TabData> entry in tabSchemaItems.ToArray())
        {
            if (entry.Key.Equals(changedByTabId))
            {
                continue;
            }

            if (entry.Value.Item.RootItem?.Id != changedRootItem.Id)
            {
                continue;
            }

            if (entry.Value.IsDirty)
            {
                entry.Value.IsStale = true;
                continue;
            }

            tabSchemaItems.TryRemove(entry.Key, out TabData _);
        }
    }
}

public class TabData(ISchemaItem item, TabId id)
{
    private readonly ConcurrentDictionary<IPersistent, List<object>> savedStates = new();
    private bool isMarkedDirty;

    public TabId Id { get; } = id;
    public ISchemaItem Item { get; } = item;
    public DocumentationComplete DocumentationData { get; set; }
    public DateTime OpenedAt { get; } = DateTime.Now;

    public bool IsDirty
    {
        get =>
            isMarkedDirty
            || !Item.IsPersisted
            || savedStates.Any(savedState =>
                !PersistedStateReader.Read(savedState.Key).SequenceEqual(savedState.Value)
            );
        set
        {
            isMarkedDirty = value;
            savedStates.Clear();
        }
    }

    public bool IsStale { get; set; }

    public void RememberSavedState(IPersistent part)
    {
        if (part.IsPersisted)
        {
            savedStates.GetOrAdd(part, PersistedStateReader.Read);
        }
    }
}
