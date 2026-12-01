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

using System.Text;
using Microsoft.Extensions.Configuration;
using NUnit.Framework;

namespace Origam.ServerTests;

[TestFixture]
public class DockerAppsettingsTemplateTests
{
    private const string Placeholder = "ExternalDomain";

    [Test]
    public void PortalBaseUrlComesFromTheExternalDomain()
    {
        const string externalDomain = "https://portal.example.com";
        string substituted = ReadTemplate()
            .Replace(Placeholder, externalDomain)
            .Replace("pathchatapp", string.Empty)
            .Replace("chatinterval", "0");

        using MemoryStream stream = new(Encoding.UTF8.GetBytes(substituted));
        IConfiguration configuration = new ConfigurationBuilder().AddJsonStream(stream).Build();

        Assert.That(configuration["UserConfig:PortalBaseUrl"], Is.EqualTo(externalDomain));
    }

    [Test]
    public void PlaceholdersSitOnePerLine()
    {
        // configureServer.sh substitutes only the first occurrence on a line
        string[] placeholders = [Placeholder, "pathchatapp", "chatinterval"];
        string[] crowdedLines = ReadTemplate()
            .Split('\n')
            .Where(line => placeholders.Any(placeholder => line.Split(placeholder).Length > 2))
            .ToArray();

        Assert.That(crowdedLines, Is.Empty);
    }

    private static string ReadTemplate()
    {
        return File.ReadAllText(
            Path.Join(TestContext.CurrentContext.TestDirectory, "docker", "appsettings.template")
        );
    }
}
