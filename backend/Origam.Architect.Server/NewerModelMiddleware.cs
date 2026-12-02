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

using Microsoft.AspNetCore.Mvc.Controllers;
using Origam.Architect.Server.Controllers;
using Origam.Architect.Server.ReturnModels;

namespace Origam.Architect.Server;

public class NewerModelMiddleware
{
    private readonly RequestDelegate next;
    private readonly string refusalMessage;

    public NewerModelMiddleware(
        RequestDelegate next,
        ModelVersionStatus modelVersionStatus,
        ILogger<NewerModelMiddleware> logger
    )
    {
        this.next = next;
        refusalMessage = CreateRefusalMessage(modelVersionStatus);
        logger.LogError(refusalMessage);
    }

    public async Task InvokeAsync(HttpContext context)
    {
        var action = context.GetEndpoint()?.Metadata.GetMetadata<ControllerActionDescriptor>();
        bool isPageRequest =
            action == null
            && (
                HttpMethods.IsGet(context.Request.Method)
                || HttpMethods.IsHead(context.Request.Method)
            );
        if (isPageRequest || action?.ControllerTypeInfo == typeof(ModelVersionController))
        {
            await next(context);
            return;
        }
        context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
        await context.Response.WriteAsJsonAsync(new { message = refusalMessage });
    }

    private static string CreateRefusalMessage(ModelVersionStatus modelVersionStatus)
    {
        NewerClassVersion newerClassVersion = modelVersionStatus.NewerClassVersion;
        string classMessage =
            newerClassVersion.SupportedVersion == null
                ? string.Format(
                    Strings.ModelVersion_UnknownClass,
                    newerClassVersion.ClassName,
                    newerClassVersion.FilePath
                )
                : string.Format(
                    Strings.ModelVersion_NewerClass,
                    newerClassVersion.ClassName,
                    newerClassVersion.ModelVersion,
                    newerClassVersion.SupportedVersion,
                    newerClassVersion.FilePath
                );
        return string.Format(
                Strings.ModelVersion_NewerThanArchitect,
                modelVersionStatus.ArchitectVersion
            )
            + " "
            + classMessage;
    }
}
