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

using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Primitives;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Moq;
using Moq.Protected;
using NUnit.Framework;
using Origam.Server.Configuration;

namespace Origam.ServerTests;

public class EiamLoginTests
{
    private const string Authority = "https://eiam.example.com/realms/test";
    private const string ClientId = "origam-test";
    private const string ClientSecret = "test-secret";
    private const string LoginCallback = "/External/Callback?returnUrl=%2Ftest";
    private const string QoaClassPrefix = "urn:qoa.eiam.admin.ch:names:tc:ac:classes:";

    private RSA rsa;
    private RsaSecurityKey signingKey;
    private Dictionary<string, object> tokenClaims;
    private Dictionary<string, StringValues> tokenRequest;

    [SetUp]
    public void SetUp()
    {
        rsa = RSA.Create(2048);
        signingKey = new RsaSecurityKey(rsa) { KeyId = "test-key" };
        tokenRequest = null;
        tokenClaims = new Dictionary<string, object>
        {
            ["sub"] = "123456789",
            ["email"] = "max.muster@example.com",
        };
    }

    [TearDown]
    public void TearDown()
    {
        rsa.Dispose();
    }

    [Test]
    public void LoginIsDisabledWithoutItsSection()
    {
        OpenIddictConfig config = CreateConfig(new Dictionary<string, string>());

        Assert.That(config.EiamLogin, Is.Null);
    }

    [TestCase("Authority")]
    [TestCase("ClientId")]
    [TestCase("ClientSecret")]
    public void MandatorySettingCannotBeOmitted(string setting)
    {
        Dictionary<string, string> settings = CreateSettings(minimumQoa: null);
        settings.Remove(setting);

        Assert.That(() => CreateConfig(settings), Throws.Exception.With.Message.Contains(setting));
    }

    [Test]
    public void UserIsMatchedByEmailUnlessConfiguredOtherwise()
    {
        Dictionary<string, string> settings = CreateSettings(minimumQoa: null);

        ExternalCallbackProcessingInfo defaultInfo = CreateConfig(settings)
            .GetExternalCallbackProcessingInfo(IdentityServerDefaults.EiamScheme);
        settings["AuthenticationType"] = "Username";
        settings["ClaimType"] = ClaimTypes.NameIdentifier;
        ExternalCallbackProcessingInfo configuredInfo = CreateConfig(settings)
            .GetExternalCallbackProcessingInfo(IdentityServerDefaults.EiamScheme);

        Assert.That(defaultInfo.AuthenticationType, Is.EqualTo(AuthenticationType.Email));
        Assert.That(defaultInfo.ClaimType, Is.EqualTo(ClaimTypes.Email));
        Assert.That(configuredInfo.AuthenticationType, Is.EqualTo(AuthenticationType.Username));
        Assert.That(configuredInfo.ClaimType, Is.EqualTo(ClaimTypes.NameIdentifier));
    }

    [TestCase(null)]
    [TestCase("40")]
    public async Task AuthorizationRequestContainsOnlyWhatEiamSupports(string minimumQoa)
    {
        await using ServiceProvider services = CreateServices(minimumQoa);

        DefaultHttpContext challenge = await Challenge(services);

        var location = new Uri(challenge.Response.Headers.Location.ToString());
        Dictionary<string, StringValues> parameters = QueryHelpers.ParseQuery(location.Query);
        Assert.That(location.GetLeftPart(UriPartial.Path), Is.EqualTo(Authority + "/auth"));
        Assert.That(parameters["client_id"].ToString(), Is.EqualTo(ClientId));
        Assert.That(parameters["response_type"].ToString(), Is.EqualTo("code"));
        Assert.That(parameters["scope"].ToString(), Is.EqualTo("openid"));
        Assert.That(parameters["code_challenge_method"].ToString(), Is.EqualTo("S256"));
        Assert.That(
            parameters["redirect_uri"].ToString(),
            Is.EqualTo("https://localhost/signin-eiam")
        );
        Assert.That(parameters, Does.Not.ContainKey("response_mode"));
        Assert.That(
            parameters.GetValueOrDefault("acr_values").ToString(),
            Is.EqualTo(minimumQoa == null ? "" : QoaClassPrefix + minimumQoa)
        );
    }

    [TestCase(null, null)]
    [TestCase(null, QoaClassPrefix + "10")]
    [TestCase("40", QoaClassPrefix + "40")]
    [TestCase("40", QoaClassPrefix + "51")]
    [TestCase("40", "urn:oasis:names:tc:SAML:2.0:ac:classes:SmartcardPKI", QoaClassPrefix + "60")]
    public async Task UserWithSufficientQoaIsSignedIn(
        string minimumQoa,
        params string[] authenticationClasses
    )
    {
        SetAuthenticationClasses(authenticationClasses);
        await using ServiceProvider services = CreateServices(minimumQoa);

        DefaultHttpContext callback = await ReturnFromEiam(services, "code", "test-code");

        Assert.That(callback.Response.Headers.Location.ToString(), Is.EqualTo(LoginCallback));
        ClaimsPrincipal user = await GetExternalUser(services, callback);
        Assert.That(user.FindFirstValue(ClaimTypes.Email), Is.EqualTo("max.muster@example.com"));
        Assert.That(user.FindFirstValue(ClaimTypes.NameIdentifier), Is.EqualTo("123456789"));
        Assert.That(tokenRequest["client_secret"].ToString(), Is.EqualTo(ClientSecret));
        Assert.That(tokenRequest["code_verifier"].ToString(), Is.Not.Empty);
    }

    [TestCase(null)]
    [TestCase(QoaClassPrefix + "30")]
    [TestCase(QoaClassPrefix)]
    [TestCase("urn:qoa.test.admin.ch:names:tc:ac:classes:60")]
    [TestCase("urn:oasis:names:tc:SAML:2.0:ac:classes:SmartcardPKI")]
    public async Task UserWithInsufficientQoaIsRejected(params string[] authenticationClasses)
    {
        SetAuthenticationClasses(authenticationClasses);
        await using ServiceProvider services = CreateServices(minimumQoa: "40");

        DefaultHttpContext callback = await ReturnFromEiam(services, "code", "test-code");

        Assert.That(
            callback.Response.Headers.Location.ToString(),
            Is.EqualTo(LoginCallback + "&remoteError=eIAM")
        );
        Assert.That(await GetExternalUser(services, callback), Is.Null);
    }

    [TestCase("access_denied")]
    [TestCase("UserCancel")]
    public async Task ErrorReportedByEiamReturnsUserToLogin(string error)
    {
        await using ServiceProvider services = CreateServices(minimumQoa: null);

        DefaultHttpContext callback = await ReturnFromEiam(services, "error", error);

        Assert.That(
            callback.Response.Headers.Location.ToString(),
            Is.EqualTo(LoginCallback + "&remoteError=eIAM")
        );
        Assert.That(await GetExternalUser(services, callback), Is.Null);
    }

    [Test]
    public async Task ResponseWithUnreadableStateReturnsUserToLogin()
    {
        await using ServiceProvider services = CreateServices(minimumQoa: null);
        DefaultHttpContext callback = CreateContext(services, "/signin-eiam");
        callback.Request.QueryString = QueryString.Create("code", "test-code").Add("state", "x");

        await Authenticate(services, callback);

        Assert.That(
            callback.Response.Headers.Location.ToString(),
            Is.EqualTo("/External/Callback?remoteError=eIAM")
        );
        Assert.That(await GetExternalUser(services, callback), Is.Null);
    }

    private static Dictionary<string, string> CreateSettings(string minimumQoa)
    {
        var settings = new Dictionary<string, string>
        {
            ["Authority"] = Authority,
            ["ClientId"] = ClientId,
            ["ClientSecret"] = ClientSecret,
        };
        if (minimumQoa != null)
        {
            settings["MinimumQoa"] = minimumQoa;
        }
        return settings;
    }

    private static OpenIddictConfig CreateConfig(Dictionary<string, string> eiamSettings)
    {
        Dictionary<string, string> settings = eiamSettings.ToDictionary(
            setting => "OpenIddictConfig:eIAMLogin:" + setting.Key,
            setting => setting.Value
        );
        settings["OpenIddictConfig:ClientApplicationTemplates:Configured"] = "true";
        return new OpenIddictConfig(
            new ConfigurationBuilder().AddInMemoryCollection(settings).Build()
        );
    }

    private ServiceProvider CreateServices(string minimumQoa)
    {
        EiamLogin eiamLogin = CreateConfig(CreateSettings(minimumQoa)).EiamLogin;
        var eiam = new Mock<HttpMessageHandler>();
        eiam.Protected()
            .Setup<Task<HttpResponseMessage>>(
                "SendAsync",
                ItExpr.IsAny<HttpRequestMessage>(),
                ItExpr.IsAny<CancellationToken>()
            )
            .Returns<HttpRequestMessage, CancellationToken>((request, _) => RespondAsEiam(request));
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddDataProtection().UseEphemeralDataProtectionProvider();
        services
            .AddAuthentication()
            .AddCookie(IdentityConstants.ExternalScheme)
            .AddOpenIdConnect(IdentityServerDefaults.EiamScheme, options =>
            {
                EiamOpenIdConnectConfiguration.Configure(options, eiamLogin);
                options.BackchannelHttpHandler = eiam.Object;
            });
        return services.BuildServiceProvider();
    }

    private async Task<HttpResponseMessage> RespondAsEiam(HttpRequestMessage request)
    {
        string path = request.RequestUri!.AbsoluteUri[Authority.Length..];
        object content = path switch
        {
            "/.well-known/openid-configuration" => new
            {
                issuer = Authority,
                authorization_endpoint = Authority + "/auth",
                token_endpoint = Authority + "/token",
                jwks_uri = Authority + "/certs",
            },
            "/certs" => new { keys = new[] { CreatePublicKey() } },
            "/token" => await CreateTokenResponse(request),
            _ => throw new ArgumentOutOfRangeException(nameof(request), path, null),
        };
        return new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(
                JsonSerializer.Serialize(content),
                Encoding.UTF8,
                "application/json"
            ),
        };
    }

    private object CreatePublicKey()
    {
        RSAParameters parameters = rsa.ExportParameters(includePrivateParameters: false);
        return new
        {
            kty = "RSA",
            use = "sig",
            alg = "RS256",
            kid = signingKey.KeyId,
            n = Base64UrlEncoder.Encode(parameters.Modulus),
            e = Base64UrlEncoder.Encode(parameters.Exponent),
        };
    }

    private async Task<object> CreateTokenResponse(HttpRequestMessage request)
    {
        tokenRequest = QueryHelpers.ParseQuery(await request.Content!.ReadAsStringAsync());
        string idToken = new JsonWebTokenHandler().CreateToken(
            new SecurityTokenDescriptor
            {
                Issuer = Authority,
                Audience = ClientId,
                Claims = tokenClaims,
                SigningCredentials = new SigningCredentials(
                    signingKey,
                    SecurityAlgorithms.RsaSha256
                ),
            }
        );
        return new
        {
            access_token = "test-access-token",
            token_type = "Bearer",
            id_token = idToken,
        };
    }

    private void SetAuthenticationClasses(string[] authenticationClasses)
    {
        if (authenticationClasses != null)
        {
            tokenClaims["acr"] =
                authenticationClasses.Length == 1
                    ? authenticationClasses[0]
                    : authenticationClasses;
        }
    }

    private static async Task<DefaultHttpContext> Challenge(IServiceProvider services)
    {
        DefaultHttpContext context = CreateContext(services, "/External/Challenge");
        await context.ChallengeAsync(
            IdentityServerDefaults.EiamScheme,
            new AuthenticationProperties { RedirectUri = LoginCallback }
        );
        return context;
    }

    private async Task<DefaultHttpContext> ReturnFromEiam(
        IServiceProvider services,
        string parameterName,
        string parameterValue
    )
    {
        DefaultHttpContext challenge = await Challenge(services);
        Dictionary<string, StringValues> parameters = QueryHelpers.ParseQuery(
            new Uri(challenge.Response.Headers.Location.ToString()).Query
        );
        tokenClaims["nonce"] = parameters["nonce"].ToString();
        DefaultHttpContext context = CreateContext(services, "/signin-eiam");
        context.Request.Headers.Cookie = GetCookies(challenge);
        context.Request.QueryString = QueryString
            .Create(parameterName, parameterValue)
            .Add("state", parameters["state"].ToString());
        await Authenticate(services, context);
        return context;
    }

    private static Task Authenticate(IServiceProvider services, HttpContext context)
    {
        var app = new ApplicationBuilder(services);
        app.UseAuthentication();
        return app.Build()(context);
    }

    private static async Task<ClaimsPrincipal> GetExternalUser(
        IServiceProvider services,
        HttpContext callback
    )
    {
        DefaultHttpContext context = CreateContext(services, "/External/Callback");
        context.Request.Headers.Cookie = GetCookies(callback);
        AuthenticateResult result = await context.AuthenticateAsync(
            IdentityConstants.ExternalScheme
        );
        return result.Principal;
    }

    private static string GetCookies(HttpContext context)
    {
        return string.Join(
            "; ",
            context.Response.Headers.SetCookie.Select(cookie => cookie!.Split(';')[0])
        );
    }

    private static DefaultHttpContext CreateContext(IServiceProvider services, string path)
    {
        var context = new DefaultHttpContext
        {
            RequestServices = services.CreateScope().ServiceProvider,
        };
        context.Request.Method = HttpMethods.Get;
        context.Request.Scheme = "https";
        context.Request.Host = new HostString("localhost");
        context.Request.Path = path;
        return context;
    }
}
