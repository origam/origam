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

using Origam.Architect.Server.ReturnModels;
using Origam.DA.Service.MetaModelUpgrade;
using Origam.Workbench.Services;

namespace Origam.Architect.Server.Services;

public class ModelVersionService(OrigamSettings settings)
{
    private readonly string architectVersion = typeof(MetaModelUpgradeService)
        .Assembly.GetName()
        .Version.ToString();

    public ModelVersionStatus ConnectModel(Workbench workbench)
    {
        try
        {
            workbench.Connect();
        }
        catch (Exception exception)
            when (FindNewerModelException(exception) is NewerModelException newerModelException)
        {
            return new ModelVersionStatus(
                UpgradedFileCount: 0,
                IsNewerThanArchitect: true,
                ArchitectVersion: architectVersion,
                NewerClassVersion: new NewerClassVersion(
                    ClassName: newerModelException.ClassName,
                    ModelVersion: newerModelException.ModelVersion.ToString(),
                    SupportedVersion: newerModelException.SupportedVersion?.ToString(),
                    FilePath: Path.GetRelativePath(
                        settings.ModelSourceControlLocation,
                        newerModelException.FilePath
                    )
                )
            );
        }
        return new ModelVersionStatus(
            UpgradedFileCount: ServiceManager
                .Services.GetService<MetaModelUpgradeService>()
                .UpgradedFileCount,
            IsNewerThanArchitect: false,
            ArchitectVersion: architectVersion,
            NewerClassVersion: null
        );
    }

    private static NewerModelException FindNewerModelException(Exception exception) =>
        exception switch
        {
            NewerModelException newerModelException => newerModelException,
            AggregateException aggregateException => aggregateException
                .InnerExceptions.Select(FindNewerModelException)
                .FirstOrDefault(innerException => innerException != null),
            _ => exception.InnerException == null
                ? null
                : FindNewerModelException(exception.InnerException),
        };
}
