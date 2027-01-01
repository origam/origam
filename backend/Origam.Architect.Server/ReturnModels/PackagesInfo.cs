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

namespace Origam.Architect.Server.ReturnModels;

public class PackagesInfo
{
    public IEnumerable<PackageModel> Packages { get; set; }
    public Guid? ActivePackageId { get; set; }
}

public class PackageModel(Guid id, string name, string version)
{
    public Guid Id { get; } = id;
    public string Name { get; } = name;
    public string Version { get; } = version;
}

public record PackageVersionInfo(Guid Id, string Name, string Version, string DatabaseVersion);
