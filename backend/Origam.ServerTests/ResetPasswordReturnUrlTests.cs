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
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Options;
using Moq;
using NUnit.Framework;
using Origam.Security.Common;
using Origam.Server.Authorization;
using Origam.Server.Configuration;
using Origam.Server.Identity.Controllers;
using Origam.Server.Identity.Models;

namespace Origam.ServerTests;

public class ResetPasswordReturnUrlTests
{
    [TestCase(null)]
    [TestCase("")]
    [TestCase("/")]
    [TestCase("/connect/authorize?client_id=web")]
    [TestCase("/connect/authorize?redirect_uri=")]
    public void MissingRedirectUriDoesNotProduceRejectedResetReturnUrl(string returnUrl)
    {
        var controller = CreateController();

        var result = controller.ForgotPassword(returnUrl);

        Assert.That(result, Is.InstanceOf<ViewResult>());
        var model = (ForgotPasswordViewModel)((ViewResult)result).Model;
        Assert.That(model.ReturnUrl, Is.Null);
        Assert.That(
            controller.ResetPassword("token", "user@example.com", model.ReturnUrl),
            Is.InstanceOf<ViewResult>()
        );
    }

    [Test]
    public void ForgotPasswordPreservesConfiguredRedirectUri()
    {
        var controller = CreateController();

        var result = controller.ForgotPassword(
            "/connect/authorize?redirect_uri=https%3A%2F%2Fweb.example%2Flogin&client_id=web"
        );

        Assert.That(result, Is.InstanceOf<ViewResult>());
        var model = (ForgotPasswordViewModel)((ViewResult)result).Model;
        Assert.That(model.ReturnUrl, Is.EqualTo("https://web.example/login"));
    }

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

        var confirmation = controller.ResetPasswordConfirmation(returnUrl);

        Assert.That(confirmation, Is.InstanceOf<ViewResult>());
        Assert.That(
            ((ResetPasswordConfirmationViewModel)((ViewResult)confirmation).Model).ReturnUrl,
            Is.EqualTo(model.ReturnUrl)
        );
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
    public async Task UnconfiguredReturnUrlRefusesReset(string returnUrl)
    {
        var controller = CreateController();

        var result = controller.ResetPassword("token", "user@example.com", returnUrl);

        Assert.That(result, Is.InstanceOf<BadRequestResult>());
        Assert.That(
            controller.ResetPasswordConfirmation(returnUrl),
            Is.InstanceOf<BadRequestResult>()
        );
        var postedModel = new ResetPasswordViewModel { ReturnUrl = returnUrl };
        Assert.That(await controller.ResetPassword(postedModel), Is.InstanceOf<BadRequestResult>());

        controller.ModelState.AddModelError("Password", "Invalid password");
        Assert.That(await controller.ResetPassword(postedModel), Is.InstanceOf<BadRequestResult>());
    }

    [TestCase(null)]
    [TestCase("")]
    public void MissingReturnUrlPreservesExistingResetBehavior(string returnUrl)
    {
        var result = CreateController().ResetPassword("token", "user@example.com", returnUrl);

        Assert.That(result, Is.InstanceOf<ViewResult>());
        Assert.That(((ResetPasswordViewModel)((ViewResult)result).Model).ReturnUrl, Is.Null);

        var confirmation = CreateController().ResetPasswordConfirmation(returnUrl);
        Assert.That(confirmation, Is.InstanceOf<ViewResult>());
        Assert.That(
            ((ResetPasswordConfirmationViewModel)((ViewResult)confirmation).Model).ReturnUrl,
            Is.Null
        );
    }

    [Test]
    public async Task MissingClientConfigurationRefusesSuppliedReturnUrl()
    {
        var controller = CreateController(configureClients: false);
        const string returnUrl = "https://web.example/login";
        var result = controller.ResetPassword("token", "user@example.com", returnUrl);

        Assert.That(result, Is.InstanceOf<BadRequestResult>());
        Assert.That(
            controller.ResetPasswordConfirmation(returnUrl),
            Is.InstanceOf<BadRequestResult>()
        );
        Assert.That(
            await controller.ResetPassword(new ResetPasswordViewModel { ReturnUrl = returnUrl }),
            Is.InstanceOf<BadRequestResult>()
        );
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("https://web.example/login")]
    [TestCase("https://mobile.example/login")]
    public async Task ValidReturnUrlSurvivesPostAndConfirmation(string returnUrl)
    {
        foreach (bool userExists in new[] { false, true })
        {
            var userManager = new Mock<UserManager<IOrigamUser>>(
                Mock.Of<IUserStore<IOrigamUser>>(),
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null
            );
            IOrigamUser user = userExists ? new User() : null;
            userManager
                .Setup(manager => manager.FindByEmailAsync("user@example.com"))
                .ReturnsAsync(user);
            userManager
                .Setup(manager => manager.ResetPasswordAsync(user, "token", "password"))
                .ReturnsAsync(IdentityResult.Success);
            var controller = CreateController(userManager: userManager.Object);

            var result = await controller.ResetPassword(
                new ResetPasswordViewModel
                {
                    Email = "user@example.com",
                    Code = "token",
                    Password = "password",
                    ReturnUrl = returnUrl,
                }
            );

            Assert.That(result, Is.InstanceOf<RedirectToActionResult>());
            var redirect = (RedirectToActionResult)result;
            Assert.That(
                redirect.ActionName,
                Is.EqualTo(nameof(AccountController.ResetPasswordConfirmation))
            );
            var confirmation = controller.ResetPasswordConfirmation(
                (string)redirect.RouteValues["returnUrl"]
            );
            Assert.That(confirmation, Is.InstanceOf<ViewResult>());
            Assert.That(
                ((ResetPasswordConfirmationViewModel)((ViewResult)confirmation).Model).ReturnUrl,
                Is.EqualTo(string.IsNullOrEmpty(returnUrl) ? null : returnUrl)
            );
            userManager.Verify(
                manager => manager.ResetPasswordAsync(user, "token", "password"),
                userExists ? Times.Once() : Times.Never()
            );
        }
    }

    [TestCase("https://web.example/login")]
    [TestCase("https://mobile.example/login")]
    public async Task AllowedReturnUrlPreservesInvalidPasswordForm(string returnUrl)
    {
        var controller = CreateController();
        controller.ModelState.AddModelError("Password", "Invalid password");
        var model = new ResetPasswordViewModel { ReturnUrl = returnUrl };

        var result = await controller.ResetPassword(model);

        Assert.That(result, Is.InstanceOf<ViewResult>());
        Assert.That(((ViewResult)result).Model, Is.SameAs(model));
    }

    private static AccountController CreateController(
        bool configureClients = true,
        UserManager<IOrigamUser> userManager = null
    )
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
            userManager: userManager,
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
