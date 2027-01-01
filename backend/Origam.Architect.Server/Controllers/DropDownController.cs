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

using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Mvc;
using Origam.Architect.Server.Models;
using Origam.Architect.Server.ReturnModels;
using Origam.Architect.Server.Services;

namespace Origam.Architect.Server.Controllers;

[ApiController]
[Route("[controller]")]
public class DropDownController(DropDownService dropDownService) : ControllerBase
{
    [HttpPost("GetValues")]
    [EndpointDescription(
        "Loads fresh dropdown options for any editor. source is Property, DataStructures, DataSources or RuleSets. "
            + "Property needs schemaItemId and propertyName, with controlSetItemId for designer widgets "
            + "or collectionName and memberId for a member of a collection. "
            + "RuleSets needs schemaItemId of the target data structure. DataStructures needs no item id. DataSources needs the designer root schemaItemId."
    )]
    public DropDownOptions GetValues([Required] [FromBody] DropDownModel input) =>
        dropDownService.GetValues(input);
}
