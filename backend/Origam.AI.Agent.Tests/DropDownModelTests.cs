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

using System.ComponentModel.DataAnnotations;
using NUnit.Framework;
using Origam.Architect.Server.Models;

namespace Origam.AI.Agent.Tests;

[TestFixture]
public class DropDownModelTests
{
    [Test]
    public void DataStructuresDoNotRequireAPropertyOrAnEditor()
    {
        var input = new DropDownModel { Source = DropDownSource.DataStructures };
        Assert.That(Validate(input), Is.Empty);
    }

    [TestCase(DropDownSource.Property)]
    [TestCase(DropDownSource.RuleSets)]
    [TestCase(DropDownSource.DataSources)]
    public void ContextualSourcesRequireASchemaItem(DropDownSource source)
    {
        var input = new DropDownModel { Source = source, PropertyName = "Rule" };
        Assert.That(
            Validate(input).SelectMany(result => result.MemberNames),
            Does.Contain(nameof(DropDownModel.SchemaItemId))
        );
    }

    [TestCase(DropDownSource.RuleSets)]
    [TestCase(DropDownSource.DataSources)]
    public void NonPropertySourcesDoNotRequireAPropertyName(DropDownSource source)
    {
        var input = new DropDownModel { Source = source, SchemaItemId = Guid.NewGuid() };
        Assert.That(Validate(input), Is.Empty);
    }

    [Test]
    public void PropertyOptionsRequireThePropertyName()
    {
        var input = new DropDownModel
        {
            Source = DropDownSource.Property,
            SchemaItemId = Guid.NewGuid(),
        };
        Assert.That(
            Validate(input).SelectMany(result => result.MemberNames),
            Does.Contain(nameof(DropDownModel.PropertyName))
        );
    }

    [Test]
    public void UnknownSourcesAreRejected()
    {
        var input = new DropDownModel { Source = (DropDownSource)999 };
        Assert.That(Validate(input), Is.Not.Empty);
    }

    private static List<ValidationResult> Validate(DropDownModel input)
    {
        var results = new List<ValidationResult>();
        Validator.TryValidateObject(
            input,
            new ValidationContext(input),
            results,
            validateAllProperties: true
        );
        return results;
    }
}
