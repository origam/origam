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

using Origam.Architect.Server.Enums;
using Origam.Architect.Server.Services;
using Origam.DA.ObjectPersistence;
using Origam.DA.Service;
using Origam.Schema;
using Origam.Schema.GuiModel;
using Origam.UI;
using Origam.Workbench.Services;

namespace Origam.Architect.Server.ReturnModels;

public enum NodeLevelType
{
    Category,
    Provider,
    Item,
}

public class TreeNode
{
    public string OrigamId { get; set; }
    public string Id { get; set; }
    public string NodeText { get; set; }
    public bool HasChildNodes { get; set; }
    public bool IsNonPersistentItem { get; set; }
    public string IconUrl { get; set; }
    public List<TreeNode> Children { get; set; }
    public EditorSubType? DefaultEditor { get; set; }
    public string ItemType { get; set; }
    public string ItemTypeName { get; set; }
    public bool? IsCurrentVersion { get; set; }
    public DeploymentStatus? DeploymentStatus { get; set; }
    public NodeLevelType NodeLevelType { get; set; } = NodeLevelType.Item;
    public bool IsInActivePackage { get; set; } = true;
    public bool IsFileDirty { get; set; }
    public bool IsFolder { get; set; }
    public bool IsMandatoryField { get; set; }
    public string Role { get; set; }

    public bool CanDrag { get; set; }

    public static string ToTreeNodeId(IBrowserNode2 node)
    {
        return node == null ? null : node.NodeId + ToNodeText(node);
    }

    public static string ToNodeText(IBrowserNode2 node)
    {
        if (node is Schema.DeploymentModel.ServiceCommandUpdateScriptActivity script)
        {
            return $"{node.NodeText} ({script.DatabaseType})";
        }

        return node.NodeText;
    }
}

public class TreeNodeFactory(
    SchemaService schemaService,
    GitNodeStatusService gitNodeStatusService,
    IDeploymentService deploymentService,
    NodeIconService nodeIconService
)
{
    public TreeNode Create(IBrowserNode2 node)
    {
        return new TreeNode
        {
            OrigamId = node.NodeId,
            Id = TreeNode.ToTreeNodeId(node),
            NodeText = TreeNode.ToNodeText(node),
            IsNonPersistentItem = node is NonpersistentSchemaItemNode,
            HasChildNodes = HasChildNodes(node),
            DefaultEditor = GetEditorType(node),
            IconUrl = nodeIconService.GetIconUrl(node),
            ItemType = node.GetType().FullName,
            ItemTypeName = node.GetType().SchemaItemDescription()?.Name,
            IsCurrentVersion = (node as Schema.DeploymentModel.DeploymentVersion)?.IsCurrentVersion,
            DeploymentStatus = GetDeploymentStatus(node),
            NodeLevelType = GetNodeLevelType(node),
            IsInActivePackage = IsInActivePackage(node),
            IsFileDirty = gitNodeStatusService.IsFileDirty(node as IPersistent),
            IsFolder = node is SchemaItemGroup,
            IsMandatoryField = node.FontStyle == "Bold",
            Role = (node as IAuthorizationContextContainer)?.AuthorizationContext,
            CanDrag = node is ISchemaItem { IsPersisted: true },
        };
    }

    public List<TreeNode> CreateChildren(IBrowserNode2 node, int depth)
    {
        return CreateNodes(
            OrderForTree(
                node.ChildNodes()
                    .Cast<IBrowserNode2>()
                    .Where(childNode => childNode is not ISchemaItem item || item.IsPersisted)
            ),
            depth
        );
    }

    public List<TreeNode> CreateNodes(IEnumerable<IBrowserNode2> nodes, int depth = 0)
    {
        var children = nodes.ToList();
        gitNodeStatusService.PrimeCache(children.OfType<IPersistent>());
        return children.Select(child => CreateRecursive(child, depth)).ToList();
    }

    private static bool HasChildNodes(IBrowserNode2 node)
    {
        if (
            node
                is SchemaItemGroup
                {
                    ParentItem: null,
                    RootProvider: AbstractSchemaItemProvider rootProvider
                } group
            && group.PersistenceProvider is FilePersistenceProvider fileProvider
        )
        {
            return fileProvider.HasRootGroupChildren(rootProvider.RootItemType, group.Id);
        }
        if (
            node is AbstractSchemaItemProvider provider
            && provider.PersistenceProvider is FilePersistenceProvider persistence
        )
        {
            // Provider contents are lazy; use the file index to avoid materializing every
            // unopened provider just to draw its expansion arrow on initial load.
            return provider.ChildGroups.Count > 0
                || persistence.HasUngroupedRootItems(provider.RootItemType);
        }
        return node.HasChildNodes;
    }

    public static IOrderedEnumerable<IBrowserNode2> OrderForTree(IEnumerable<IBrowserNode2> nodes)
    {
        return nodes.OrderBy(node => node);
    }

    public TreeNode CreateRecursive(IBrowserNode2 node, int remainingDepth)
    {
        TreeNode treeNode = Create(node);
        if (remainingDepth > 0 && treeNode.HasChildNodes)
        {
            treeNode.Children = CreateChildren(node, remainingDepth - 1);
        }
        return treeNode;
    }

    public ISchemaItemProvider FindRootProvider(string nodeId)
    {
        return schemaService
            .ActiveExtension.ChildNodes()
            .Cast<SchemaItemProviderGroup>()
            .SelectMany(x => x.ChildNodes().Cast<ISchemaItemProvider>())
            .FirstOrDefault(x => x.NodeId == nodeId);
    }

    private DeploymentStatus? GetDeploymentStatus(IBrowserNode2 node)
    {
        if (node is not Schema.DeploymentModel.DeploymentVersion version)
        {
            return null;
        }
        if (!version.UpdateScriptActivities.Any())
        {
            return null;
        }
        PackageVersion deployedVersion = deploymentService.CurrentDeployedVersion(version.Package);
        return version.Version <= deployedVersion
            ? DeploymentStatus.Done
            : DeploymentStatus.Pending;
    }

    private NodeLevelType GetNodeLevelType(IBrowserNode2 node)
    {
        if (node is SchemaItemProviderGroup)
        {
            return NodeLevelType.Category;
        }
        if (node is AbstractSchemaItemProvider)
        {
            return NodeLevelType.Provider;
        }
        return NodeLevelType.Item;
    }

    private bool IsInActivePackage(IBrowserNode2 node)
    {
        if (node is ISchemaItem || node is SchemaItemGroup)
        {
            return schemaService.IsItemFromExtension(node);
        }
        return true;
    }

    private EditorSubType? GetEditorType(IBrowserNode2 node)
    {
        if (node is not ISchemaItem || node is Package)
        {
            return null;
        }

        string itemType = node.GetType().ToString();
        if (itemType == "Origam.Schema.DeploymentModel.ServiceCommandUpdateScriptActivity")
        {
            return EditorSubType.DeploymentScriptsEditor;
        }
        if (itemType == "Origam.Schema.GuiModel.FormControlSet")
        {
            return EditorSubType.ScreenEditor;
        }
        if (
            itemType == "Origam.Schema.GuiModel.PanelControlSet"
            || itemType == "Origam.Schema.GuiModel.ControlSetItem"
        )
        {
            return EditorSubType.ScreenSectionEditor;
        }
        if (
            itemType == "Origam.Schema.EntityModel.XslTransformation"
            || itemType == "Origam.Schema.RuleModel.XslRule"
            || itemType == "Origam.Schema.RuleModel.EndRule"
            || itemType == "Origam.Schema.RuleModel.ComplexDataRule"
        )
        {
            return EditorSubType.XsltEditor;
        }
        if (itemType == "Origam.Schema.EntityModel.XsdDataStructure")
        {
            return EditorSubType.GridEditor;
        }
        if (itemType == "Origam.Schema.DeploymentModel.ServiceCommandUpdateScriptActivity")
        {
            return EditorSubType.GridEditor;
        }
        if (node is EntityUIAction)
        {
            return EditorSubType.GridEditor;
        }
        if (itemType == "Origam.Schema.WorkflowModel.Workflow")
        {
            return EditorSubType.GridEditor;
        }
        return EditorSubType.GridEditor;
    }
}

public enum EditorSubType
{
    DeploymentScriptsEditor,
    GridEditor,
    XsltEditor,
    ScreenSectionEditor,
    ScreenEditor,
}
