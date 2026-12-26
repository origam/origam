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

namespace Origam.Architect.Server.Controllers;

[ApiController]
[Route("[controller]")]
public class PropertyEditorController(PropertyEditorService propertyService, TabService tabService)
    : ControllerBase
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
                SelectedOption = editorProperty.SelectedOption,
                AllowCustomValue = editorProperty.AllowCustomValue,
                DropDownError = editorProperty.DropDownError,
            });
        return new UpdatePropertiesResult
        {
            PropertyUpdates = propertyUpdates,
            IsDirty = tab.IsDirty,
        };
    }

    [HttpPost("GetCollection")]
    public List<CollectionMember> GetCollection([Required] [FromBody] CollectionModel input) =>
        propertyService.GetCollectionMembers(
            tabService.OpenDefaultTab(input.SchemaItemId).Item,
            input.PropertyName
        );
}
