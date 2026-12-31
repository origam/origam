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

using Microsoft.AspNetCore.Mvc;
using Origam.Architect.Server.Models;
using Origam.Architect.Server.ReturnModels;
using Origam.Architect.Server.Services;
using Origam.Workbench.Services;

namespace Origam.Architect.Server.Controllers;

[ApiController]
[Route("[controller]")]
public class PackageController(
    SchemaService schemaService,
    PackageService packageService,
    PackageReferenceService packageReferenceService
) : ControllerBase
{
    [HttpGet("GetAll")]
    public PackagesInfo GetAll()
    {
        var packages = schemaService
            .AllPackages.OrderBy(x => x.Name)
            .Select(x => new PackageModel(x.Id, x.NodeText, x.Version.ToString()));

        return new PackagesInfo
        {
            Packages = packages,
            ActivePackageId =
                schemaService.ActiveSchemaExtensionId == Guid.Empty
                    ? null
                    : schemaService.ActiveSchemaExtensionId,
        };
    }

    [HttpPost("SetActive")]
    public ActionResult SetActive([FromBody] PackageIdentifier package)
    {
        SecurityManager.SetServerIdentity();
        schemaService.LoadSchema(package.Id);
        return Ok();
    }

    [HttpPost("CheckVersion")]
    public IReadOnlyList<PackageVersionInfo> CheckVersion([FromBody] PackageIdentifier package) =>
        packageService.CheckVersion(package.Id);

    [HttpPost("UpdateDatabase")]
    public ActionResult UpdateDatabase([FromBody] PackageIdentifier package)
    {
        packageService.UpdateDatabase(package.Id);
        return Ok();
    }

    [HttpPost("Create")]
    public PackageModel Create([FromBody] CreatePackageModel input) => packageService.Create(input);

    [HttpPost("Delete")]
    public ActionResult Delete([FromBody] DeletePackageModel input)
    {
        packageService.Delete(input);
        return Ok();
    }

    [HttpGet("References")]
    public PackageReferencesInfo GetReferences() => packageReferenceService.GetReferences();

    [HttpPost("UpdateReferences")]
    public ActionResult UpdateReferences([FromBody] UpdatePackageReferencesModel input)
    {
        packageReferenceService.UpdateReferences(input);
        return Ok();
    }
}

public record PackageIdentifier(Guid Id);
