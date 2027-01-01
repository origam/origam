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

using System;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;

namespace Origam.Server.Configuration;

internal static class EiamOpenIdConnectConfiguration
{
    private const string QoaClassPrefix = "urn:qoa.eiam.admin.ch:names:tc:ac:classes:";

    public static void Configure(OpenIdConnectOptions options, EiamLogin eiamLogin)
    {
        options.Authority = eiamLogin.Authority;
        options.ClientId = eiamLogin.ClientId;
        options.ClientSecret = eiamLogin.ClientSecret;
        options.CallbackPath = "/signin-eiam";
        options.SignInScheme = IdentityConstants.ExternalScheme;
        options.ResponseType = OpenIdConnectResponseType.Code;
        options.ResponseMode = OpenIdConnectResponseMode.Query;
        options.Scope.Clear();
        options.Scope.Add(OpenIdConnectScope.OpenId);
        options.Events.OnRemoteFailure = ReturnToLogin;
        if (eiamLogin.MinimumQoa is int minimumQoa)
        {
            options.AdditionalAuthorizationParameters["acr_values"] =
                QoaClassPrefix + minimumQoa.ToString(CultureInfo.InvariantCulture);
            options.Events.OnTokenValidated = context => RequireQoa(context, minimumQoa);
        }
    }

    private static Task RequireQoa(TokenValidatedContext context, int minimumQoa)
    {
        string[] authenticationClasses = context
            .SecurityToken.Claims.Where(claim => claim.Type == JwtRegisteredClaimNames.Acr)
            .Select(claim => claim.Value)
            .ToArray();
        if (
            !authenticationClasses.Any(authenticationClass =>
                IsQoaSufficient(authenticationClass, minimumQoa)
            )
        )
        {
            throw new AuthenticationFailureException(
                string.Format(
                    Resources.ErrorInsufficientQoa,
                    string.Join(separator: ", ", authenticationClasses),
                    minimumQoa
                )
            );
        }
        return Task.CompletedTask;
    }

    private static bool IsQoaSufficient(string authenticationClass, int minimumQoa)
    {
        return authenticationClass.StartsWith(QoaClassPrefix, StringComparison.Ordinal)
            && int.TryParse(
                authenticationClass[QoaClassPrefix.Length..],
                CultureInfo.InvariantCulture,
                out int qoa
            )
            && qoa >= minimumQoa;
    }

    private static Task ReturnToLogin(RemoteFailureContext context)
    {
        context.Response.Redirect(
            QueryHelpers.AddQueryString(
                context.Properties?.RedirectUri ?? "/External/Callback",
                name: "remoteError",
                context.Scheme.Name
            )
        );
        context.HandleResponse();
        return Task.CompletedTask;
    }
}
