#region license

/*
Copyright 2005 - 2021 Advantage Solutions, s. r. o.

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
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Security.Cryptography.X509Certificates;
using Microsoft.AspNetCore.Authentication.Google;
using Microsoft.AspNetCore.Authentication.MicrosoftAccount;
using Microsoft.Extensions.Configuration;
using Origam.Extensions;

namespace Origam.Server.Configuration;

public enum AuthenticationType
{
    Email,
    Username,
}

public enum AuthenticationMethod
{
    Cookie,
    Token,
}

public static class IdentityServerDefaults
{
    public const string AzureAdScheme = "AzureAd";
    public const string EiamScheme = "eIAM";
    public const string WindowsAdScheme = "Windows";
}

public class OpenIddictConfig
{
    private readonly IReadOnlyDictionary<string, string[]> additionalAuthenticationTemplates;

    public GoogleLogin GoogleLogin { get; }
    public MicrosoftLogin MicrosoftLogin { get; }
    public AzureAdLogin AzureAdLogin { get; }
    public EiamLogin EiamLogin { get; }
    public bool CookieSlidingExpiration { get; }
    public int CookieExpirationMinutes { get; }
    public int AccessTokenExpirationMinutes { get; }
    public int RefreshTokenExpirationMinutes { get; }
    public string AuthenticationPostProcessor { get; }
    public string AccessTokenIssuer { get; }
    public string SigningCertificatePath { get; }
    public string SigningCertificatePassword { get; }
    public string EncryptionCertificatePath { get; }
    public string EncryptionCertificatePassword { get; }
    public string SigningCertificateThumbprint { get; }
    public string EncryptionCertificateThumbprint { get; }
    public StoreLocation CertificateStoreLocation { get; }
    public StoreName CertificateStoreName { get; }
    public string FallbackGeneratedCertificateDirectory { get; }
    public AuthenticationMethod PrivateApiAuthenticationMethod { get; }
    public IReadOnlyDictionary<
        string,
        AuthenticationMethod
    > PrivateApiAdditionalAuthenticationMethods { get; }
    public ClientApplicationTemplates ClientApplicationTemplates { get; set; }

    public OpenIddictConfig(IConfiguration configuration)
    {
        var openIddictSection = configuration.GetSectionOrThrow("OpenIddictConfig");
        SigningCertificatePath = openIddictSection.GetValue<string>("SigningCertificatePath");
        SigningCertificatePassword = openIddictSection.GetValue<string>(
            "SigningCertificatePassword"
        );
        EncryptionCertificatePath = openIddictSection.GetValue<string>("EncryptionCertificatePath");
        EncryptionCertificatePassword = openIddictSection.GetValue<string>(
            "EncryptionCertificatePassword"
        );
        SigningCertificateThumbprint = openIddictSection.GetValue<string>(
            "SigningCertificateThumbprint"
        );
        EncryptionCertificateThumbprint = openIddictSection.GetValue<string>(
            "EncryptionCertificateThumbprint"
        );
        CertificateStoreLocation = openIddictSection.GetValue(
            key: "CertificateStoreLocation",
            defaultValue: StoreLocation.LocalMachine
        );
        CertificateStoreName = openIddictSection.GetValue(
            key: "CertificateStoreName",
            defaultValue: StoreName.My
        );
        FallbackGeneratedCertificateDirectory = openIddictSection.GetValue<string>(
            "FallbackGeneratedCertificateDirectory"
        );
        CookieSlidingExpiration = openIddictSection.GetValue(
            key: "CookieSlidingExpiration",
            defaultValue: true
        );
        PrivateApiAuthenticationMethod = openIddictSection.GetValue(
            key: "PrivateApiAuthenticationMethod",
            AuthenticationMethod.Cookie
        );
        PrivateApiAdditionalAuthenticationMethods = openIddictSection
            .GetSection("PrivateApiAdditionalAuthenticationMethods")
            .GetChildren()
            .Select(endpoint =>
            {
                string path = endpoint["Path"];
                ArgumentException.ThrowIfNullOrEmpty(path, endpoint.Path + ":Path");
                return new KeyValuePair<string, AuthenticationMethod>(
                    path,
                    ParseAdditionalAuthenticationMethod(path, endpoint["Method"])
                );
            })
            .ToDictionary(
                endpoint => endpoint.Key,
                endpoint => endpoint.Value,
                StringComparer.Ordinal
            );
        foreach (var endpoint in PrivateApiAdditionalAuthenticationMethods)
        {
            // PathString also validates that endpoint paths start with '/'.
            _ = new Microsoft.AspNetCore.Http.PathString(endpoint.Key);
        }
        additionalAuthenticationTemplates = PrivateApiAdditionalAuthenticationMethods
            .Where(endpoint => endpoint.Key.Split('/').Any(IsPathParameter))
            .ToDictionary(
                endpoint => endpoint.Key,
                endpoint => endpoint.Key.Split('/'),
                StringComparer.Ordinal
            );
        CookieExpirationMinutes = openIddictSection.GetValue(
            key: "CookieExpirationMinutes",
            defaultValue: 60
        );
        AccessTokenExpirationMinutes = openIddictSection.GetValue(
            key: "AccessTokenExpirationMinutes",
            defaultValue: 60
        );
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(AccessTokenExpirationMinutes);
        RefreshTokenExpirationMinutes = openIddictSection.GetValue(
            key: "RefreshTokenExpirationMinutes",
            defaultValue: 20_160 // 14 days
        );
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(RefreshTokenExpirationMinutes);
        GoogleLogin = ConfigureGoogleLogin(openIddictSection);
        MicrosoftLogin = ConfigureMicrosoftLogin(openIddictSection);
        AzureAdLogin = ConfigureAzureAdLogin(openIddictSection);
        EiamLogin = ConfigureEiamLogin(openIddictSection);
        var clientSection = openIddictSection.GetSectionOrThrow("ClientApplicationTemplates");
        ClientApplicationTemplates = new ClientApplicationTemplates
        {
            WebClient = ConfigureWebClient(clientSection),
            MobileClient = ConfigureMobileClient(clientSection),
            ServerClient = ConfigureServerClient(clientSection),
        };
        AuthenticationPostProcessor = openIddictSection.GetValue(
            key: "AuthenticationPostProcessor",
            defaultValue: ""
        );
        AccessTokenIssuer = openIddictSection.GetValue(key: "AccessTokenIssuer", defaultValue: "");
    }

    public IEnumerable<AuthenticationMethod> GetPrivateApiAuthenticationMethods(string path)
    {
        yield return PrivateApiAuthenticationMethod;
        if (PrivateApiAdditionalAuthenticationMethods.TryGetValue(path, out var additionalMethod))
        {
            if (additionalMethod != PrivateApiAuthenticationMethod)
            {
                yield return additionalMethod;
            }
            yield break;
        }
        if (additionalAuthenticationTemplates.Count == 0)
        {
            yield break;
        }
        string[] pathSegments = path.Split('/');
        foreach (var template in additionalAuthenticationTemplates)
        {
            additionalMethod = PrivateApiAdditionalAuthenticationMethods[template.Key];
            if (
                additionalMethod != PrivateApiAuthenticationMethod
                && MatchesPath(template.Value, pathSegments)
            )
            {
                yield return additionalMethod;
                yield break;
            }
        }
    }

    private static bool MatchesPath(string[] templateSegments, string[] pathSegments)
    {
        if (templateSegments.Length != pathSegments.Length)
        {
            return false;
        }
        for (int i = 0; i < templateSegments.Length; i++)
        {
            if (IsPathParameter(templateSegments[i]))
            {
                if (pathSegments[i].Length == 0)
                {
                    return false;
                }
            }
            else if (!string.Equals(templateSegments[i], pathSegments[i], StringComparison.Ordinal))
            {
                return false;
            }
        }
        return true;
    }

    private static bool IsPathParameter(string segment)
    {
        return segment.Length > 2
            && segment[0] == '{'
            && segment[^1] == '}'
            && segment.IndexOf(value: '{', startIndex: 1) < 0
            && segment.IndexOf('}') == segment.Length - 1;
    }

    private static AuthenticationMethod ParseAdditionalAuthenticationMethod(
        string endpointPath,
        string value
    )
    {
        if (
            !Enum.TryParse(value, ignoreCase: true, out AuthenticationMethod method)
            || !Enum.IsDefined(method)
        )
        {
            throw new ArgumentOutOfRangeException(
                nameof(PrivateApiAdditionalAuthenticationMethods),
                value,
                string.Format(
                    Resources.ErrorInvalidAdditionalAuthenticationMethod,
                    value,
                    endpointPath,
                    string.Join(separator: ", ", Enum.GetNames<AuthenticationMethod>())
                )
            );
        }
        return method;
    }

    private ServerClient ConfigureServerClient(IConfigurationSection identityServerSection)
    {
        var serverClientSection = identityServerSection.GetSection("ServerClient");
        if (serverClientSection.Exists())
        {
            return new ServerClient
            {
                ClientSecret = serverClientSection.GetStringOrThrow("ClientSecret"),
            };
        }
        return null;
    }

    private MobileClient ConfigureMobileClient(IConfigurationSection identityServerSection)
    {
        var mobileClientSection = identityServerSection.GetSection("MobileClient");
        if (mobileClientSection.GetChildren().Any())
        {
            return new MobileClient
            {
                PostLogoutRedirectUris = mobileClientSection
                    .GetSectionOrThrow("PostLogoutRedirectUris")
                    .GetStringArrayOrThrow(),
                RedirectUris = mobileClientSection
                    .GetSectionOrThrow("RedirectUris")
                    .GetStringArrayOrThrow(),
            };
        }
        return null;
    }

    private WebClient ConfigureWebClient(IConfigurationSection identityServerSection)
    {
        var webClientSection = identityServerSection.GetSection("WebClient");
        if (webClientSection.GetChildren().Any())
        {
            return new WebClient
            {
                PostLogoutRedirectUris = webClientSection
                    .GetSectionOrThrow("PostLogoutRedirectUris")
                    .GetStringArrayOrThrow(),
                RedirectUris = webClientSection
                    .GetSectionOrThrow("RedirectUris")
                    .GetStringArrayOrThrow()
                    .Select(x => x.Replace(oldValue: "#", newValue: ""))
                    .ToArray(),
                AllowedCorsOrigins = webClientSection
                    .GetSection("AllowedCorsOrigins")
                    ?.Get<string[]>()
                    ?? [],
            };
        }
        return null;
    }

    private GoogleLogin ConfigureGoogleLogin(IConfigurationSection identityServerSection)
    {
        var googleLoginSection = identityServerSection.GetSection("GoogleLogin");
        if (googleLoginSection.GetChildren().Any())
        {
            return new GoogleLogin(googleLoginSection)
            {
                ClientId = googleLoginSection.GetStringOrThrow("ClientId"),
                ClientSecret = googleLoginSection.GetStringOrThrow("ClientSecret"),
            };
        }
        return null;
    }

    private MicrosoftLogin ConfigureMicrosoftLogin(IConfigurationSection identityServerSection)
    {
        var microsoftLoginSection = identityServerSection.GetSection("MicrosoftLogin");
        if (microsoftLoginSection.GetChildren().Any())
        {
            return new MicrosoftLogin(microsoftLoginSection)
            {
                ClientId = microsoftLoginSection.GetStringOrThrow("ClientId"),
                ClientSecret = microsoftLoginSection.GetStringOrThrow("ClientSecret"),
            };
        }
        return null;
    }

    private AzureAdLogin ConfigureAzureAdLogin(IConfigurationSection identityServerSection)
    {
        var azureAdLoginSection = identityServerSection.GetSection("AzureAdLogin");
        if (azureAdLoginSection.GetChildren().Any())
        {
            return new AzureAdLogin(azureAdLoginSection)
            {
                ClientId = azureAdLoginSection.GetStringOrThrow("ClientId"),
                TenantId = azureAdLoginSection.GetStringOrThrow("TenantId"),
            };
        }
        return null;
    }

    private EiamLogin ConfigureEiamLogin(IConfigurationSection identityServerSection)
    {
        var eiamLoginSection = identityServerSection.GetSection("eIAMLogin");
        if (eiamLoginSection.GetChildren().Any())
        {
            return new EiamLogin(eiamLoginSection)
            {
                Authority = eiamLoginSection.GetStringOrThrow("Authority"),
                ClientId = eiamLoginSection.GetStringOrThrow("ClientId"),
                ClientSecret = eiamLoginSection.GetStringOrThrow("ClientSecret"),
                MinimumQoa = eiamLoginSection.GetValue<int?>("MinimumQoa"),
            };
        }
        return null;
    }

    public ExternalCallbackProcessingInfo GetExternalCallbackProcessingInfo(
        string authenticationScheme
    )
    {
        switch (authenticationScheme)
        {
            case GoogleDefaults.AuthenticationScheme:
            {
                return GoogleLogin;
            }
            case MicrosoftAccountDefaults.AuthenticationScheme:
            {
                return MicrosoftLogin;
            }
            case IdentityServerDefaults.AzureAdScheme:
            {
                return AzureAdLogin;
            }
            case IdentityServerDefaults.EiamScheme:
            {
                return EiamLogin;
            }
            case IdentityServerDefaults.WindowsAdScheme:
            {
                return new WindowsLogin();
            }
            default:
            {
                throw new ArgumentOutOfRangeException(
                    nameof(authenticationScheme),
                    $@"Invalid authentication scheme {authenticationScheme}"
                );
            }
        }
    }
}

public class ServerClient
{
    public string ClientSecret { get; set; }
}

public class WebClient
{
    public string[] RedirectUris { get; set; }
    public string[] PostLogoutRedirectUris { get; set; }
    public string[] AllowedCorsOrigins { get; set; }
}

public class MobileClient
{
    public string[] RedirectUris { get; set; }
    public string[] PostLogoutRedirectUris { get; set; }
}

public abstract class ExternalCallbackProcessingInfo
{
    public AuthenticationType AuthenticationType { get; set; }
    public string ClaimType { get; set; }

    protected ExternalCallbackProcessingInfo(IConfigurationSection configurationSection)
    {
        AuthenticationType = configurationSection.GetValue(
            key: "AuthenticationType",
            AuthenticationType.Email
        );
        ClaimType = configurationSection.GetValue(key: "ClaimType", ClaimTypes.Email);
    }

    protected ExternalCallbackProcessingInfo() { }
}

public class GoogleLogin : ExternalCallbackProcessingInfo
{
    public string ClientId { get; set; }
    public string ClientSecret { get; set; }

    public GoogleLogin(IConfigurationSection configurationSection)
        : base(configurationSection) { }
}

public class MicrosoftLogin : ExternalCallbackProcessingInfo
{
    public string ClientId { get; set; }
    public string ClientSecret { get; set; }

    public MicrosoftLogin(IConfigurationSection configurationSection)
        : base(configurationSection) { }
}

public class AzureAdLogin : ExternalCallbackProcessingInfo
{
    public string ClientId { get; set; }
    public string TenantId { get; set; }

    public AzureAdLogin(IConfigurationSection configurationSection)
        : base(configurationSection) { }
}

public class WindowsLogin : ExternalCallbackProcessingInfo
{
    public WindowsLogin(IConfigurationSection configurationSection)
        : base(configurationSection) { }

    public WindowsLogin()
    {
        AuthenticationType = AuthenticationType.Username;
        ClaimType = "name";
    }
}

public class ClientApplicationTemplates
{
    public MobileClient MobileClient { get; set; }
    public WebClient WebClient { get; set; }
    public ServerClient ServerClient { get; set; }
}
