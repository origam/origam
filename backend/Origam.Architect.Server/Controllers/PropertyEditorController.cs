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

using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Mvc;
using Origam.Architect.Server.Models;
using Origam.Architect.Server.ReturnModels;
using Origam.Architect.Server.Services;
using Origam.Architect.Server.Services.CollectionEditor;

namespace Origam.Architect.Server.Controllers;

[ApiController]
[Route("[controller]")]
public class PropertyEditorController(
    PropertyEditorService propertyService,
    CollectionEditorService collectionService,
    TabService tabService
) : ControllerBase
{
    [HttpPost("Update")]
    public UpdatePropertiesResult Update([FromBody] ChangesModel changes)
    {
        TabData tab = tabService.ChangesToTabData(changes);
        IEnumerable<PropertyUpdate> propertyUpdates = propertyService
            .GetEditorPropertiesWithErrors(tab.Item)
            .Select(editorProperty => new PropertyUpdate
            {
                PropertyName = editorProperty.Name,
                Type = editorProperty.Type,
                Value = editorProperty.Value,
                ReadOnly = editorProperty.ReadOnly,
                Errors = editorProperty.Errors,
                DropDownValues = editorProperty.DropDownValues ?? Array.Empty<DropDownValue>(),
                DropDownError = editorProperty.DropDownError,
            });
        return new UpdatePropertiesResult
        {
            PropertyUpdates = propertyUpdates,
            IsDirty = tab.IsDirty,
        };
    }

    [HttpPost("GetCollection")]
    [EndpointDescription(
        "Read a collection property of a model item, for example the Ancestors of an entity: its "
            + "members and the newMembers that can be added."
    )]
    public CollectionData GetCollection([Required] [FromBody] CollectionModel input) =>
        collectionService.GetCollection(input);

    [HttpPost("AddCollectionMember")]
    [EndpointDescription(
        "Add a member to a collection property. newMember is the value of one of the newMembers, "
            + "never its name. POST /Tab/PersistChanges with the same schemaItemId saves it."
    )]
    public CollectionData AddCollectionMember(
        [Required] [FromBody] NewCollectionMemberModel input
    ) => collectionService.AddMember(input);

    [HttpPost("RemoveCollectionMember")]
    [EndpointDescription(
        "Remove one member from a collection property; the item that owns the collection stays. "
            + "POST /Tab/PersistChanges with the same schemaItemId saves it."
    )]
    public CollectionData RemoveCollectionMember(
        [Required] [FromBody] CollectionMemberModel input
    ) => collectionService.RemoveMember(input);

    [HttpPost("UpdateCollectionMember")]
    [EndpointDescription(
        "Change properties of one member of a collection property. POST /Tab/PersistChanges with "
            + "the same schemaItemId saves it."
    )]
    public CollectionData UpdateCollectionMember(
        [Required] [FromBody] CollectionMemberChangesModel input
    ) => collectionService.UpdateMember(input);
}
