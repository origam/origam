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
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Xml;
using System.Xml.XPath;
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
    [TestCase("str:padding(3)", "   ")]
    [TestCase("count(str:split('a b c'))", "3")]
    [TestCase("count(str:tokenize('a b c'))", "3")]
    [TestCase("str:encode-uri('a b', true())", "a%20b")]
    [TestCase("str:encode-uri('a b', true(), 'utf-8')", "a%20b")]
    [TestCase("count(str:tokenize('a,b,c', ','))", "3")]
    [TestCase("regexp:test(/ROOT/Text, '^abc$')", "true")]
    [TestCase("count(set:distinct(/ROOT/Value))", "2")]
    [TestCase("count(random:random-sequence(3))", "3")]
    [TestCase("count(random:random-sequence(3, 0.5))", "3")]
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

    [TestCase("date", "urn:custom")]
    [TestCase("custom", "http://exslt.org/dates-and-times")]
    [TestCase("xml", "urn:custom")]
    [TestCase("xmlns", "urn:custom")]
    [TestCase("custom", "http://www.w3.org/XML/1998/namespace")]
    [TestCase("custom", "http://www.w3.org/2000/xmlns/")]
    [TestCase("custom", "http://www.w3.org/1999/XSL/Transform")]
    public void ShouldRejectCollisionsWithExsltInBothEngines(string prefix, string namespaceUri)
    {
        var definitions = new[]
        {
            new XsltFunctionsDefinition(new ExsltStrings(), prefix, namespaceUri),
        };
        AssertRegistrationRejected(definitions);
    }

    [TestCase("custom", "urn:other")]
    [TestCase("other", "urn:custom")]
    public void ShouldRejectDuplicateModelRegistrationsInBothEngines(
        string prefix,
        string namespaceUri
    )
    {
        var definitions = new[]
        {
            new XsltFunctionsDefinition(new ExsltStrings(), "custom", "urn:custom"),
            new XsltFunctionsDefinition(new ExsltStrings(), prefix, namespaceUri),
        };
        AssertRegistrationRejected(definitions);
    }

    private static void AssertRegistrationRejected(XsltFunctionsDefinition[] definitions)
    {
        var xpathError = Assert.Throws<ArgumentException>(() =>
            new OrigamXsltContext(new NameTable(), definitions)
        );
        var xsltError = Assert.Throws<ArgumentException>(() => new CompiledXsltEngine(definitions));
        Assert.That(xpathError.Message, Is.EqualTo(xsltError.Message));
    }

    [TestCase("test:Optional()", "default:2:True")]
    [TestCase("test:Optional('text')", "text:2:True")]
    [TestCase("test:Optional('text', 3)", "text:3:True")]
    [TestCase("test:Optional('text', 3, false())", "text:3:False")]
    [TestCase("test:Choose('text')", "string")]
    [TestCase("test:Choose(1)", "number")]
    [TestCase("test:Choose(true())", "boolean")]
    [TestCase("test:Choose(/*)", "nodes")]
    [TestCase("test:ExactArity('text')", "exact")]
    [TestCase("test:ExactArity('text', 2)", "optional")]
    [TestCase("test:Converted(12)", "12")]
    [TestCase("test:alias()", "default:2:True")]
    [TestCase("test:NullDefault()", "null")]
    [TestCase("test:MissingDefault()", "missing")]
    public void ShouldBindCompatibleOverloadsAndOptionalArguments(string xpath, string expected)
    {
        var navigator = new XmlDocument().CreateNavigator();
        var expression = navigator.Compile(xpath);
        expression.SetContext(CreateBindingContext());

        Assert.That(navigator.Evaluate(expression), Is.EqualTo(expected));
    }

    [TestCase("Optional", 4)]
    [TestCase("Required", 0)]
    [TestCase("Required", 1)]
    [TestCase("Missing", 0)]
    [TestCase("NodesOnly", 1)]
    public void ShouldRejectIncompatibleOverloads(string name, int argumentCount)
    {
        var argumentTypes = Enumerable.Repeat(XPathResultType.String, argumentCount).ToArray();

        Assert.Throws<XsltException>(() =>
            CreateBindingContext().ResolveFunction("test", name, argumentTypes)
        );
    }

    [Test]
    public void ShouldRejectEquallyCompatibleNumericOverloads()
    {
        Assert.Throws<XsltException>(() =>
            CreateBindingContext()
                .ResolveFunction("test", "Ambiguous", new[] { XPathResultType.Number })
        );
    }

    [Test]
    public void ShouldPreferObjectForUnknownArgumentTypes()
    {
        var context = CreateBindingContext();
        var function = context.ResolveFunction("test", "Choose", new[] { XPathResultType.Any });

        Assert.That(function.Invoke(context, new object[] { "text" }, null), Is.EqualTo("object"));
    }

    [Test]
    public void ShouldSupplyDefaultsWithoutChangingCallerArguments()
    {
        var context = CreateBindingContext();
        var function = context.ResolveFunction(
            "test",
            "Optional",
            new[] { XPathResultType.String }
        );
        var arguments = new object[] { "text" };

        Assert.That(function.Minargs, Is.Zero);
        Assert.That(function.Maxargs, Is.EqualTo(3));
        Assert.That(function.Invoke(context, arguments, null), Is.EqualTo("text:2:True"));
        Assert.That(arguments, Is.EqualTo(new object[] { "text" }));
    }

    [TestCase(0)]
    [TestCase(3)]
    public void ShouldRejectInvalidArgumentCountsDuringInvocation(int count)
    {
        var context = CreateBindingContext();
        var function = context.ResolveFunction(
            "test",
            "Required",
            new[] { XPathResultType.String, XPathResultType.Number }
        );

        Assert.Throws<XsltException>(() => function.Invoke(context, new object[count], null));
    }

    [TestCase("day-name")]
    [TestCase("DayName")]
    [TestCase("month-name")]
    [TestCase("MonthName")]
    public void ShouldUseDerivedDateFunctions(string name)
    {
        CultureInfo previousCulture = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo("cs-CZ");
            var navigator = new XmlDocument().CreateNavigator();
            var expression = navigator.Compile($"date2:{name}('2026-01-02T03:04:05')");
            expression.SetContext(new ExsltContext(new NameTable()));
            var expected = navigator.Evaluate(expression);
            expression.SetContext(
                new OrigamXsltContext(new NameTable(), Array.Empty<XsltFunctionsDefinition>())
            );

            Assert.That(navigator.Evaluate(expression), Is.EqualTo(expected));
        }
        finally
        {
            CultureInfo.CurrentCulture = previousCulture;
        }
    }

    [Test]
    public void ShouldPreservePreviouslySupportedExsltNamespacesAndSignatures()
    {
        var original = new ExsltContext(new NameTable());
        var context = new OrigamXsltContext(
            new NameTable(),
            Array.Empty<XsltFunctionsDefinition>()
        );
        foreach (var binding in original.GetNamespacesInScope(XmlNamespaceScope.All))
        {
            Assert.That(context.LookupNamespace(binding.Key), Is.EqualTo(binding.Value));
        }
        foreach (var definition in ExsltFunctionContainerFactory.Create())
        {
            int supportedSignatures = 0;
            foreach (
                var method in definition
                    .Container.GetType()
                    .GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.Static)
            )
            {
                var argumentTypes = method
                    .GetParameters()
                    .Select(parameter => OrigamXsltContext.GetXPathType(parameter.ParameterType))
                    .ToArray();
                IXsltContextFunction previous;
                try
                {
                    previous = original.ResolveFunction(
                        definition.NameSpacePrefix,
                        method.Name,
                        argumentTypes
                    );
                }
                catch (XPathException)
                {
                    continue;
                }
                var current = context.ResolveFunction(
                    definition.NameSpacePrefix,
                    method.Name,
                    argumentTypes
                );
                Assert.That(current.Minargs, Is.EqualTo(previous.Minargs), method.ToString());
                Assert.That(current.Maxargs, Is.EqualTo(previous.Maxargs), method.ToString());
                Assert.That(current.ReturnType, Is.EqualTo(previous.ReturnType), method.ToString());
                supportedSignatures++;
            }
            Assert.That(supportedSignatures, Is.GreaterThan(0), definition.NameSpacePrefix);
        }
    }

    private static OrigamXsltContext CreateBindingContext()
    {
        return new OrigamXsltContext(
            new NameTable(),
            new[] { new XsltFunctionsDefinition(new BindingFunctions(), "test", "urn:test") }
        );
    }

    public class BindingFunctions
    {
        [XsltFunction("alias")]
        public string Optional(string text = "default", int count = 2, bool enabled = true)
        {
            return $"{text}:{count}:{enabled}";
        }

        public string Choose(string value) => "string";

        public string Choose(double value) => "number";

        public string Choose(bool value) => "boolean";

        public string Choose(XPathNodeIterator value) => "nodes";

        public string Choose(object value) => "object";

        public string ExactArity(string value) => "exact";

        public string ExactArity(string value, int count = 2) => "optional";

        public string Converted(string value) => value;

        public string Required(string value, int count) => value;

        public string NodesOnly(XPathNodeIterator value) => "nodes";

        public string Ambiguous(double value) => "double";

        public string Ambiguous(int value) => "int";

        public string NullDefault(string value = null) => value ?? "null";

        public string MissingDefault([Optional] object value)
        {
            return ReferenceEquals(value, Missing.Value) ? "missing" : "supplied";
        }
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
