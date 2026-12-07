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


using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Options;
using NUnit.Framework;
using Origam.Server.Configuration;
using Origam.Server.Identity.Controllers;
using Origam.Server.Identity.Models;

namespace Origam.ServerTests;

public class ResetPasswordReturnUrlTests
{
    [TestCase("https://web.example/login")]
    [TestCase("https://mobile.example/login")]
    [TestCase("https%3A%2F%2Fweb.example%2Flogin")]
    public void ConfiguredRedirectReturnUrlStartsReset(string returnUrl)
    {
        var controller = CreateController();

        var result = controller.ResetPassword("token", "user@example.com", returnUrl);

        Assert.That(result, Is.InstanceOf<ViewResult>());
        var model = (ResetPasswordViewModel)((ViewResult)result).Model;
        Assert.That(model.ReturnUrl, Is.EqualTo(Uri.UnescapeDataString(returnUrl)));
    }

    [TestCase("https://evil.example/login")]
    [TestCase("https://web.example.evil.example/login")]
    [TestCase("https://web.example@evil.example/login")]
    [TestCase("https://web.example/login/evil")]
    [TestCase("https://web.example/login?returnUrl=https://evil.example")]
    [TestCase("https://web.example/Login")]
    [TestCase("http://web.example/login")]
    [TestCase("https://web.example:444/login")]
    [TestCase("//evil.example/login")]
    [TestCase("/unconfigured")]
    [TestCase("javascript:alert(1)")]
    [TestCase("https%3A%2F%2Fevil.example%2Flogin")]
    [TestCase("https%253A%252F%252Fweb.example%252Flogin")]
    [TestCase("https://web.example/callback")]
    [TestCase("https://mobile.example/callback")]
    [TestCase(" ")]
    public void UnconfiguredReturnUrlRefusesReset(string returnUrl)
    {
        var controller = CreateController();

        var result = controller.ResetPassword("token", "user@example.com", returnUrl);

        Assert.That(result, Is.InstanceOf<BadRequestResult>());
    }

    [TestCase(null)]
    [TestCase("")]
    public void MissingReturnUrlPreservesExistingResetBehavior(string returnUrl)
    {
        var result = CreateController().ResetPassword("token", "user@example.com", returnUrl);

        Assert.That(result, Is.InstanceOf<ViewResult>());
        Assert.That(((ResetPasswordViewModel)((ViewResult)result).Model).ReturnUrl, Is.Null);
    }

    [Test]
    public void MissingClientConfigurationRefusesSuppliedReturnUrl()
    {
        var result = CreateController(configureClients: false)
            .ResetPassword("token", "user@example.com", "https://web.example/login");

        Assert.That(result, Is.InstanceOf<BadRequestResult>());
    }

    private static AccountController CreateController(bool configureClients = true)
    {
        var settings = new Dictionary<string, string>
        {
            ["OpenIddictConfig:ClientApplicationTemplates:Configured"] = "true",
        };
        if (configureClients)
        {
            settings[
                "OpenIddictConfig:ClientApplicationTemplates:WebClient:PostLogoutRedirectUris:0"
            ] = "https://web.example/callback";
            settings["OpenIddictConfig:ClientApplicationTemplates:WebClient:RedirectUris:0"] =
                "https://web.example/login";
            settings[
                "OpenIddictConfig:ClientApplicationTemplates:MobileClient:PostLogoutRedirectUris:0"
            ] = "https://mobile.example/callback";
            settings["OpenIddictConfig:ClientApplicationTemplates:MobileClient:RedirectUris:0"] =
                "https://mobile.example/login";
        }
        var config = new OpenIddictConfig(
            new ConfigurationBuilder().AddInMemoryCollection(settings).Build()
        );
        return new AccountController(
            userManager: null,
            signInManager: null,
            schemeProvider: null,
            mailService: null,
            userConfig: Options.Create(new UserConfig()),
            localizer: null,
            requestLocalizationOptions: Options.Create(new RequestLocalizationOptions()),
            configOptions: Options.Create(new IdentityGuiConfig { AllowPasswordReset = true }),
            logger: null,
            openIddictConfig: config
        );
    }
}
