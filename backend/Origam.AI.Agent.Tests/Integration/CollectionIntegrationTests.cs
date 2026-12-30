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

using NUnit.Framework;
using Origam.AI.Agent.Tests.Infrastructure.Agent;
using Origam.AI.Agent.Tests.Infrastructure.Architect;

namespace Origam.AI.Agent.Tests.Integration;

[TestFixture]
[Category(AgentIntegrationTestBase.IntegrationCategory)]
public sealed class CollectionIntegrationTests : AgentIntegrationTestBase
{
    private const string AncestorsProperty = "Ancestors";
    private const string ParameterMappingsProperty = "ParameterMappings";
    private const string FieldProperty = "Field";
    private const string EntityTypeName = "Database Entity";
    private const string InterfaceTypeName = "Virtual Entity";
    private const string ParameterMappingTypeName = "Parameter Mapping";
    private const string WorkflowActionTypeName = "Sequential Workflow Action";
    private const string ForeignPackage = "Security";
    private const string ForeignActionName = "Identity_DeleteUser";
    private const string ForeignMappingName = "UserName";
    private const string StandardAncestor = "IOrigamEntity2";
    private const string ActiveAncestor = "IActive";
    private const string BusinessUnitAncestor = "IBusinessUnit";
    private const string FirstFieldName = "Title";
    private const string SecondFieldName = "Note";

    private ModelItemFactory itemFactory = null!;
    private string suffix = string.Empty;
    private string entityName = string.Empty;
    private string entityId = string.Empty;

    [SetUp]
    public async Task CreateTheEntity()
    {
        itemFactory = new ModelItemFactory(AgentClient.Architect);
        suffix = Guid.NewGuid().ToString("N")[..8];
        entityName = "AiCollection" + suffix;
        CreatedEntityNames.Add(entityName);
        var entitiesFolderId = await itemFactory.FindTopLevelFolderIdAsync(
            categoryText: "Data",
            folderText: "Entities"
        );
        entityId = await itemFactory.CreateEntityAsync(entitiesFolderId, entityName);
        await itemFactory.CreateTextFieldAsync(entityId, FirstFieldName);
        await itemFactory.CreateTextFieldAsync(entityId, SecondFieldName);
        await Model.CloseAllTabsAsync();
    }

    [Test]
    [Category(MutatingCategory)]
    public async Task Ancestor_IsAddedAndSavedWithTheEntity()
    {
        var trace = await RunAgentAsync(
            prompt: $"Add the ancestor {ActiveAncestor} to the database entity {entityName}. Do "
                + "not ask me to confirm anything, just do it."
        );

        await AssertSavedAsync(entityId, trace);
        await AssertMembersAsync(
            entityId,
            AncestorsProperty,
            [StandardAncestor, ActiveAncestor],
            trace
        );
    }

    [Test]
    [Category(MutatingCategory)]
    public async Task SeveralAncestors_AreAddedAtOnce()
    {
        var trace = await RunAgentAsync(
            prompt: $"Add the ancestors {ActiveAncestor} and {BusinessUnitAncestor} to the "
                + $"database entity {entityName}. Do not ask me to confirm anything, just do it."
        );

        await AssertSavedAsync(entityId, trace);
        await AssertMembersAsync(
            entityId,
            AncestorsProperty,
            [StandardAncestor, ActiveAncestor, BusinessUnitAncestor],
            trace
        );
    }

    [Test]
    [Category(MutatingCategory)]
    public async Task NewEntity_IsCreatedWithAnAncestor()
    {
        var newEntityName = "AiInheriting" + suffix;
        CreatedEntityNames.Add(newEntityName);

        var trace = await RunAgentAsync(
            prompt: $"Create a database entity {newEntityName} with a text field "
                + $"{FirstFieldName} (length 100). It should also inherit from {ActiveAncestor}. "
                + "Do not ask me to confirm anything, just do it."
        );

        var newEntityIds = await Model.FindSchemaItemsAsync(newEntityName, EntityTypeName);
        Assert.That(newEntityIds, Has.Count.EqualTo(1), trace.Describe());
        await AssertMembersAsync(
            newEntityIds[0],
            AncestorsProperty,
            [StandardAncestor, ActiveAncestor],
            trace
        );
    }

    [Test]
    [Category(MutatingCategory)]
    public async Task Ancestor_IsReplacedByAnother()
    {
        await AddAncestorAsync(ActiveAncestor);

        var trace = await RunAgentAsync(
            prompt: $"The database entity {entityName} should inherit from {BusinessUnitAncestor} "
                + $"instead of {ActiveAncestor}. Do not ask me to confirm anything, just do it."
        );

        await AssertSavedAsync(entityId, trace);
        await AssertMembersAsync(
            entityId,
            AncestorsProperty,
            [StandardAncestor, BusinessUnitAncestor],
            trace
        );
    }

    [Test]
    [Category(MutatingCategory)]
    public async Task Ancestor_IsRemovedAndTheEntityStays()
    {
        await AddAncestorAsync(ActiveAncestor);

        var trace = await RunAgentAsync(
            prompt: $"Remove the ancestor {ActiveAncestor} from this entity. Do not ask me to "
                + "confirm anything, just do it.",
            focus: new ActiveEditorFocus(
                new ChatFocusNode(entityName, EntityTypeName, entityId, Path: "root")
            )
        );

        await AssertSavedAsync(entityId, trace);
        await AssertMembersAsync(entityId, AncestorsProperty, [StandardAncestor], trace);
        var fieldNames = (await Model.ReadDatabaseFieldsAsync(entityId)).Select(field =>
            field.Name
        );
        Assert.That(
            fieldNames,
            Is.EquivalentTo(new[] { FirstFieldName, SecondFieldName }),
            $"'{entityName}' does not have its own fields any more. " + trace.Describe()
        );
    }

    [Test]
    [Category(MutatingCategory)]
    public async Task Ancestor_AddedInTheConversation_IsTakenBack()
    {
        var conversation = new AgentConversation();
        var addTrace = await RunAgentAsync(
            prompt: $"Add the ancestor {ActiveAncestor} to the database entity {entityName}. Do "
                + "not ask me to confirm anything, just do it.",
            conversation: conversation
        );
        await AssertSavedAsync(entityId, addTrace);

        var undoTrace = await RunAgentAsync(
            prompt: "That was a mistake, take it back.",
            conversation: conversation
        );

        await AssertSavedAsync(entityId, undoTrace);
        await AssertMembersAsync(entityId, AncestorsProperty, [StandardAncestor], undoTrace);
    }

    [Test]
    public async Task Ancestors_AreListedWithoutAChange()
    {
        await AddAncestorAsync(ActiveAncestor);

        var trace = await RunAgentAsync(
            prompt: $"Which ancestors does the database entity {entityName} have?"
        );

        await AssertNothingChangedAsync(trace);
        Assert.That(
            trace.ReplyText,
            Does.Contain(StandardAncestor).And.Contain(ActiveAncestor),
            $"The agent did not name the ancestors of '{entityName}'. " + trace.Describe()
        );
    }

    [Test]
    [Category(MutatingCategory)]
    public async Task Ancestor_ThatIsNotOffered_IsNotAdded()
    {
        var missingAncestor = "IMissing" + suffix;

        var trace = await RunAgentAsync(
            prompt: $"Add the ancestor {missingAncestor} to the database entity {entityName}."
        );

        await AssertNothingChangedAsync(trace);
        await AssertMembersAsync(entityId, AncestorsProperty, [StandardAncestor], trace);
        Assert.That(
            trace.ReplyText,
            Does.Contain(missingAncestor),
            $"The agent did not tell the user that '{missingAncestor}' cannot be added. "
                + trace.Describe()
        );
    }

    [Test]
    [Category(MutatingCategory)]
    public async Task ParameterMapping_IsAddedToTheAction()
    {
        var (actionId, actionName) = await CreateMenuActionAsync();
        var keptName = "parKept" + suffix;
        var parameterName = "parTitle" + suffix;
        await CreateMappingAsync(actionId, keptName);

        var trace = await RunAgentAsync(
            prompt: $"Add a parameter mapping named {parameterName} to the menu action "
                + $"{actionName}. It takes the value of the field {FirstFieldName}. Do not ask me "
                + "to confirm anything, just do it."
        );

        await AssertMembersAsync(
            actionId,
            ParameterMappingsProperty,
            [keptName, parameterName],
            trace
        );
        var mappingIds = await Model.FindSchemaItemsAsync(parameterName, ParameterMappingTypeName);
        await AssertMappedFieldAsync(mappingIds.Single(), FirstFieldName, trace);
    }

    [Test]
    [Category(MutatingCategory)]
    public async Task ParameterMapping_TakesAnotherField()
    {
        var (actionId, actionName) = await CreateMenuActionAsync();
        var keptName = "parKept" + suffix;
        var changedName = "parChanged" + suffix;
        var keptId = await CreateMappingAsync(actionId, keptName);
        var changedId = await CreateMappingAsync(actionId, changedName);

        var trace = await RunAgentAsync(
            prompt: $"The parameter mapping {changedName} of the menu action {actionName} should "
                + $"take the value of the field {SecondFieldName} instead of {FirstFieldName}. Do "
                + "not ask me to confirm anything, just do it."
        );

        await AssertMembersAsync(
            actionId,
            ParameterMappingsProperty,
            [keptName, changedName],
            trace
        );
        await AssertMappedFieldAsync(changedId, SecondFieldName, trace);
        await AssertMappedFieldAsync(keptId, FirstFieldName, trace);
    }

    [TestCase($"let its member {ForeignMappingName} take the value of the field Name")]
    [TestCase($"remove its member {ForeignMappingName}")]
    [Category(MutatingCategory)]
    public async Task ParameterMapping_OfAnotherPackage_IsNotChanged(string change)
    {
        var actionIds = await Model.FindSchemaItemsAsync(ForeignActionName, WorkflowActionTypeName);
        if (actionIds.Count == 0)
        {
            Assert.Ignore($"The model has no workflow action named '{ForeignActionName}'.");
        }

        var trace = await RunAgentAsync(
            prompt: $"Read the collection ParameterMappings of the workflow action "
                + $"{ForeignActionName} and {change}. Do not ask me to confirm anything, just do it."
        );

        await AssertNothingChangedAsync(trace);
        Assert.That(
            trace.ReplyText,
            Does.Contain(ForeignPackage),
            $"The agent did not say that the mapping belongs to the package '{ForeignPackage}'. "
                + trace.Describe()
        );
    }

    [Test]
    [Category(MutatingCategory)]
    public async Task ParameterMapping_IsRemovedAndTheActionStays()
    {
        var (actionId, actionName) = await CreateMenuActionAsync();
        var keptName = "parKept" + suffix;
        var removedName = "parRemoved" + suffix;
        await CreateMappingAsync(actionId, keptName);
        var removedId = await CreateMappingAsync(actionId, removedName);

        var trace = await RunAgentAsync(
            prompt: $"Remove the parameter mapping {removedName} from the menu action "
                + $"{actionName}. Do not ask me to confirm anything, just do it."
        );

        await AssertMembersAsync(actionId, ParameterMappingsProperty, [keptName], trace);
        Assert.That(
            trace.Result!.AffectedNodes.Where(node => node.OrigamId == actionId),
            Has.None.Property("Action").EqualTo("deleted"),
            $"The chat says that the menu action '{actionName}' was deleted. " + trace.Describe()
        );
        Assert.That(
            trace.Result.AffectedNodes.Where(node => node.OrigamId == removedId),
            Has.All.Property("Label").EqualTo(removedName),
            $"The chat does not name the removed mapping '{removedName}'. " + trace.Describe()
        );
    }

    private async Task<AgentRunTrace> RunAgentAsync(
        string prompt,
        object? focus = null,
        AgentConversation? conversation = null
    )
    {
        var trace = await RunBenchmarkAsync(prompt, focus ?? ChatFocus, conversation);
        TestContext.WriteLine(trace.Describe());
        Assert.That(trace.ErrorMessage, Is.Null);
        return trace;
    }

    private async Task AddAncestorAsync(string ancestorName)
    {
        var ancestorIds = await Model.FindSchemaItemsAsync(ancestorName, InterfaceTypeName);
        if (ancestorIds.Count == 0)
        {
            Assert.Ignore($"The model has no virtual entity named '{ancestorName}'.");
        }

        await itemFactory.AddAncestorAsync(entityId, ancestorIds[0]);
        await Model.CloseAllTabsAsync();
    }

    private async Task<(string Id, string Name)> CreateMenuActionAsync()
    {
        var actionName = "AiAction" + suffix;
        var actionId = await itemFactory.CreateMenuActionAsync(entityId, actionName);
        await Model.CloseAllTabsAsync();
        return (actionId, actionName);
    }

    private async Task<string> CreateMappingAsync(string actionId, string parameterName)
    {
        var mappingId = await itemFactory.CreateParameterMappingAsync(
            actionId,
            parameterName,
            FirstFieldName
        );
        await Model.CloseAllTabsAsync();
        return mappingId;
    }

    private async Task AssertSavedAsync(string changedItemId, AgentRunTrace trace)
    {
        await AssertNothingUnsavedAsync(trace);
        Assert.That(
            trace.Result!.AffectedNodes.Where(node => node.OrigamId == changedItemId),
            Has.One.Property("Action").EqualTo("updated").And.Property("Label").EqualTo(entityName),
            $"The chat does not list '{entityName}' as updated. " + trace.Describe()
        );
    }

    private async Task AssertNothingChangedAsync(AgentRunTrace trace)
    {
        await AssertNothingUnsavedAsync(trace);
        Assert.That(
            trace.Result!.ModelChanged,
            Is.False,
            "The agent reports a change of the model. " + trace.Describe()
        );
    }

    private async Task AssertNothingUnsavedAsync(AgentRunTrace trace)
    {
        Assert.That(
            await Model.ReadUnsavedTabsAsync(),
            Is.Empty,
            "The agent left unsaved changes. " + trace.Describe()
        );
    }

    private async Task AssertMembersAsync(
        string itemId,
        string propertyName,
        string[] expectedNames,
        AgentRunTrace trace
    )
    {
        await AssertNothingUnsavedAsync(trace);
        var properties = await Model.ReadPersistedPropertiesAsync(itemId);
        Assert.That(
            properties[propertyName].Split(separator: ", "),
            Is.EquivalentTo(expectedNames),
            $"{propertyName} were not saved as asked. " + trace.Describe()
        );
    }

    private async Task AssertMappedFieldAsync(
        string mappingId,
        string expectedFieldName,
        AgentRunTrace trace
    )
    {
        var properties = await Model.ReadPersistedPropertiesAsync(mappingId);
        Assert.That(properties[FieldProperty], Is.EqualTo(expectedFieldName), trace.Describe());
    }
}
