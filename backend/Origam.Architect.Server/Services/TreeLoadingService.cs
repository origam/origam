#region license

/*
Copyright 2005 - 2027 Advantage Solutions, s. r. o.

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

using Origam.Architect.Server.Models;
using Origam.Architect.Server.ReturnModels;
using Origam.DA.Service;
using Origam.Schema;
using Origam.Service.Core;
using Origam.UI;
using Origam.Workbench.Services;

namespace Origam.Architect.Server.Services;

public class TreeLoadingService(
    SchemaService schemaService,
    SchemaNodeRetriever schemaNodeRetriever,
    TreeNodeFactory treeNodeFactory,
    ILogger<TreeLoadingService> logger
)
{
    private const int ExpansionBatchSize = 64;

    public List<TreeNode> GetChildren(Guid id, bool isNonPersistentItem, string nodeText)
    {
        IBrowserNode2 node = schemaNodeRetriever.Retrieve<IBrowserNode2>(id);
        if (isNonPersistentItem)
        {
            node = new NonpersistentSchemaItemNode { NodeText = nodeText, ParentNode = node };
        }
        if (
            node
                is SchemaItemGroup
                {
                    ParentItem: null,
                    RootProvider: AbstractSchemaItemProvider rootProvider
                } group
            && group.PersistenceProvider is FilePersistenceProvider persistence
        )
        {
            var children = group
                .ChildGroups.Cast<IBrowserNode2>()
                .Concat(
                    GetRootItems(rootProvider, persistence, group.Id).Where(item => !item.IsDeleted)
                );
            return treeNodeFactory.CreateNodes(TreeNodeFactory.OrderForTree(children));
        }
        return treeNodeFactory.CreateChildren(node, depth: 0);
    }

    public List<TreeNode> GetProviderTopChildren(ISchemaItemProvider provider)
    {
        IEnumerable<ISchemaItem> items;
        if (
            provider is AbstractSchemaItemProvider rootProvider
            && provider.PersistenceProvider is FilePersistenceProvider persistence
        )
        {
            items = GetRootItems(rootProvider, persistence, Guid.Empty);
        }
        else
        {
            items = provider.ChildItems.Where(item => item.Group == null);
        }
        var nodes = provider
            .ChildGroups.Where(group => group.ParentGroup == null)
            .OrderBy(group => group.NodeText)
            .Cast<IBrowserNode2>()
            .Concat(TreeNodeFactory.OrderForTree(items));
        return treeNodeFactory.CreateNodes(nodes);
    }

    private static List<ISchemaItem> GetRootItems(
        AbstractSchemaItemProvider provider,
        FilePersistenceProvider persistence,
        Guid groupId
    )
    {
        var items = persistence.RetrieveRootItemsInGroup(provider.RootItemType, groupId);
        foreach (ISchemaItem item in items)
        {
            item.RootProvider = provider;
        }
        return items;
    }

    public List<ExpandedChildrenResult> Restore(
        RestoreExpandedChildrenModel input,
        CancellationToken cancellationToken
    )
    {
        var expandedIds = input.ExpandedNodeIds.ToHashSet(StringComparer.Ordinal);
        var queue = new Queue<NodeRefModel>(input.Nodes.Where(node => node != null));
        var visited = new HashSet<string>(StringComparer.Ordinal);
        var results = new List<ExpandedChildrenResult>();
        while (queue.TryDequeue(out NodeRefModel reference) && results.Count < ExpansionBatchSize)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (schemaService.ActiveExtension?.Id != input.PackageId)
            {
                break;
            }
            string nodeId = reference.Id + reference.NodeText;
            if (!expandedIds.Contains(nodeId) || !visited.Add(nodeId))
            {
                continue;
            }
            var result = new ExpandedChildrenResult { Id = nodeId };
            try
            {
                if (Guid.TryParse(reference.Id, out Guid id))
                {
                    result.Children = GetChildren(
                        id,
                        reference.IsNonPersistentItem,
                        reference.NodeText
                    );
                }
                else
                {
                    ISchemaItemProvider provider = treeNodeFactory.FindRootProvider(reference.Id);
                    if (provider != null)
                    {
                        result.Children = GetProviderTopChildren(provider);
                    }
                }
                foreach (TreeNode child in result.Children)
                {
                    if (child.HasChildNodes && expandedIds.Contains(child.Id))
                    {
                        queue.Enqueue(
                            new NodeRefModel
                            {
                                Id = child.OrigamId,
                                NodeText = child.NodeText,
                                IsNonPersistentItem = child.IsNonPersistentItem,
                            }
                        );
                    }
                }
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                logger.LogWarning(exception, Strings.TreeBranchLoadFailed, reference.NodeText);
                result.Error =
                    exception is IUserException
                        ? exception.Message
                        : string.Format(Strings.TreeBranchLoadFailed, reference.NodeText);
            }
            results.Add(result);
        }
        return results;
    }
}
