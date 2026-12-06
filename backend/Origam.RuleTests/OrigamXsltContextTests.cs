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
using System.IO;
using System.Xml;
using System.Xml.Xsl;
using Mvp.Xml.Exslt;
using NUnit.Framework;
using Origam.Rule.Xslt;
using Origam.Rule.XsltFunctions;

namespace Origam.RuleTests;

[TestFixture]
public class OrigamXsltContextTests
{
    [TestCase("date:date(/ROOT/Date)", "2026-01-02")]
    [TestCase("date:date(/ROOT/@date)", "2026-01-02")]
    [TestCase("date:date(string(/ROOT/Date))", "2026-01-02")]
    [TestCase("date:date('2026-01-02T03:04:05')", "2026-01-02")]
    [TestCase("date:date(/ROOT/Missing)", "")]
    [TestCase("date:year(/ROOT/Date)", "2026")]
    [TestCase("date:seconds(/ROOT/Date) < date:seconds('2026-01-03T00:00:00')", "true")]
    [TestCase("date:year(date:date-time()) > 2000", "true")]
    [TestCase("math:sqrt(/ROOT/Value)", "4")]
    [TestCase("math:max(/ROOT/Value)", "25")]
    [TestCase("str:replace(/ROOT/Text, 'b', 'X')", "aXc")]
    [TestCase("str:padding(3, 'x')", "xxx")]
    [TestCase("count(str:tokenize('a,b,c', ','))", "3")]
    [TestCase("regexp:test(/ROOT/Text, '^abc$')", "true")]
    [TestCase("count(set:distinct(/ROOT/Value))", "2")]
    [TestCase("count(random:random-sequence(3))", "3")]
    [TestCase("date2:day-name(/ROOT/Date, 'en-US')", "Friday")]
    [TestCase("math2:avg(/ROOT/Value)", "19")]
    [TestCase("count(regexp2:tokenize(/ROOT/Text, 'b'))", "2")]
    [TestCase("set2:subset(/ROOT/Value[1], /ROOT/Value)", "true")]
    [TestCase("str2:uppercase(/ROOT/Text)", "ABC")]
    [TestCase("dyn2:evaluate(/ROOT, 'count(Value)')", "3")]
    public void ShouldEvaluateExsltFunctionsLikeXslt(string xpath, string expected)
    {
        var document = new XmlDocument();
        document.LoadXml(
            "<ROOT date='2026-01-02T03:04:05'>"
                + "<Date>2026-01-02T03:04:05</Date><Date>2027-02-03T04:05:06</Date>"
                + "<Value>16</Value><Value>25</Value><Value>16</Value><Text>abc</Text>"
                + "</ROOT>"
        );
        var navigator = document.CreateNavigator();
        var expression = navigator.Compile($"string({xpath})");
        expression.SetContext(
            new OrigamXsltContext(new NameTable(), Array.Empty<XsltFunctionsDefinition>())
        );

        Assert.That(navigator.Evaluate(expression), Is.EqualTo(expected));
        Assert.That(EvaluateInXslt(document, xpath), Is.EqualTo(expected));
    }

    [TestCase("date:date()")]
    [TestCase("date:date-time()")]
    [TestCase("date:date(date:date())")]
    public void ShouldEvaluateCurrentDateFunctionsWithoutArguments(string xpath)
    {
        var navigator = new XmlDocument().CreateNavigator();
        var expression = navigator.Compile(xpath);
        expression.SetContext(
            new OrigamXsltContext(new NameTable(), Array.Empty<XsltFunctionsDefinition>())
        );

        var result = (string)navigator.Evaluate(expression);

        Assert.That(result, Is.Not.Empty);
        Assert.DoesNotThrow(() =>
            XmlConvert.ToDateTime(result, XmlDateTimeSerializationMode.RoundtripKind)
        );
    }

    [TestCase("custom")]
    [TestCase("date")]
    public void ShouldPreserveModelFunctionNamespaces(string prefix)
    {
        var navigator = new XmlDocument().CreateNavigator();
        var expression = navigator.Compile($"{prefix}:replace('abc', 'b', 'X')");
        expression.SetContext(
            new OrigamXsltContext(
                new NameTable(),
                new[] { new XsltFunctionsDefinition(new ExsltStrings(), prefix, "urn:custom") }
            )
        );

        Assert.That(navigator.Evaluate(expression), Is.EqualTo("aXc"));
    }

    private static string EvaluateInXslt(XmlDocument document, string xpath)
    {
        var stylesheet = new XmlDocument();
        stylesheet.LoadXml(
            "<xsl:stylesheet xmlns:xsl='http://www.w3.org/1999/XSL/Transform' version='1.0'>"
                + "<xsl:output method='text'/><xsl:template match='/'>"
                + "<xsl:value-of/></xsl:template></xsl:stylesheet>"
        );
        var arguments = new XsltArgumentList();
        foreach (var definition in ExsltFunctionContainerFactory.Create())
        {
            stylesheet.DocumentElement.SetAttribute(
                $"xmlns:{definition.NameSpacePrefix}",
                definition.NameSpaceUri
            );
            arguments.AddExtensionObject(definition.NameSpaceUri, definition.Container);
        }
        ((XmlElement)stylesheet.GetElementsByTagName("xsl:value-of")[0]).SetAttribute(
            "select",
            xpath
        );

        var transform = new XslCompiledTransform();
        transform.Load(stylesheet);
        using var output = new StringWriter(CultureInfo.InvariantCulture);
        transform.Transform(document, arguments, output);
        return output.ToString();
    }
}
