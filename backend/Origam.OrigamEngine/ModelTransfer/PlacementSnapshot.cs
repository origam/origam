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

using System;
using System.Collections.Generic;
using System.Linq;
using Origam.Schema;
using Origam.Schema.GuiModel;
using Origam.UI;

namespace Origam.OrigamEngine.ModelTransfer;

internal class PlacementSnapshot
{
    private readonly List<Action> restoreActions = [];

    public PlacementSnapshot(IBrowserNode2 node)
    {
        if (node is SchemaItemGroup rootGroup)
        {
            foreach (SchemaItemGroup group in rootGroup.ChildGroupsRecursive.Prepend(rootGroup))
            {
                AddGroup(group);
                foreach (ISchemaItem item in group.ChildItems)
                {
                    AddItemWithDescendants(item);
                }
            }
        }
        else if (node is ISchemaItem item)
        {
            AddItemWithDescendants(item);
        }
    }

    public void Restore()
    {
        foreach (Action restore in restoreActions)
        {
            restore();
        }
    }

    private void AddGroup(SchemaItemGroup group)
    {
        Guid parentGroupId = group.ParentGroupId;
        Guid packageId = group.SchemaExtensionId;
        restoreActions.Add(() =>
        {
            group.ParentGroupId = parentGroupId;
            group.SchemaExtensionId = packageId;
        });
    }

    private void AddItemWithDescendants(ISchemaItem rootItem)
    {
        foreach (ISchemaItem item in rootItem.ChildItemsRecursive.Prepend(rootItem))
        {
            AddItem(item);
        }
        if (rootItem is PanelControlSet { PanelControl: { } panelControl })
        {
            AddItemWithDescendants(panelControl);
        }
    }

    private void AddItem(ISchemaItem item)
    {
        ISchemaItem parent = item.ParentItem;
        SchemaItemGroup group = item.Group;
        Package package = item.Package;
        bool isAbstract = item.IsAbstract;
        restoreActions.Add(() =>
        {
            if (item.ParentItem?.Id != parent?.Id)
            {
                item.ParentItem?.ChildItems.Remove(item);
                item.ParentItem = parent;
                parent?.ChildItems.Add(item);
            }
            item.Group = group;
            item.Package = package;
            item.IsAbstract = isAbstract;
        });
    }
}
