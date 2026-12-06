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
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Xml;
using System.Xml.XPath;
using System.Xml.Xsl;
using Mvp.Xml.Exslt;
using NUnit.Framework;
using Origam.Rule.Xslt;
using Origam.Rule.XsltFunctions;
using Origam.Service.Core;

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
        var engine = new CompiledXsltEngine(definitions);
        var xsltError = Assert.Throws<ArgumentException>(() =>
            engine.Transform(
                new XmlContainer("<root />"),
                StatefulStylesheet("'unused'"),
                null,
                null,
                null,
                false
            )
        );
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
                Assert.That(current.ArgTypes, Is.EqualTo(previous.ArgTypes), method.ToString());
                supportedSignatures++;
            }
            Assert.That(supportedSignatures, Is.GreaterThan(0), definition.NameSpacePrefix);
        }
    }

    [TestCase("AsBoolean", "false", true)]
    [TestCase("AsBoolean", "0", true)]
    [TestCase("AsBoolean", " ", true)]
    [TestCase("AsBoolean", "", false)]
    [TestCase("AsBoolean", double.NaN, false)]
    [TestCase("AsBoolean", 0.0, false)]
    [TestCase("AsBoolean", -0.0, false)]
    [TestCase("AsBoolean", double.PositiveInfinity, true)]
    [TestCase("AsNumber", true, 1.0)]
    [TestCase("AsNumber", false, 0.0)]
    [TestCase("AsNumber", "", double.NaN)]
    [TestCase("AsNumber", "invalid", double.NaN)]
    [TestCase("AsNumber", "+1", 1.0)]
    [TestCase("AsNumber", "1e2", 100.0)]
    [TestCase("AsNumber", "INF", double.NaN)]
    [TestCase("AsNumber", "  -1.5  ", -1.5)]
    [TestCase("AsString", true, "true")]
    [TestCase("AsString", false, "false")]
    [TestCase("AsString", double.NaN, "NaN")]
    [TestCase("AsString", double.PositiveInfinity, "Infinity")]
    [TestCase("AsString", double.NegativeInfinity, "-Infinity")]
    [TestCase("AsString", -0.0, "0")]
    public void ShouldConvertScalarArgumentsLikeXslt(string name, object value, object expected)
    {
        Assert.That(
            InvokeExsltConversion(name, value, OrigamXsltContext.GetXPathType(value.GetType())),
            Is.EqualTo(expected)
        );
    }

    [TestCase("AsBoolean", "/ROOT/Empty", true)]
    [TestCase("AsBoolean", "/ROOT/Missing", false)]
    [TestCase("AsBoolean", "/ROOT/Value", true)]
    [TestCase("AsNumber", "/ROOT/Missing", double.NaN)]
    [TestCase("AsNumber", "/ROOT/Text", double.NaN)]
    [TestCase("AsNumber", "/ROOT/Value", 16.0)]
    [TestCase("AsString", "/ROOT/Value", "16")]
    public void ShouldConvertNodesWithoutAdvancingTheArgument(
        string name,
        string path,
        object expected
    )
    {
        var document = CreateParityDocument();
        var nodes = document.CreateNavigator().Select(path);
        Assert.That(
            InvokeExsltConversion(name, nodes, XPathResultType.NodeSet),
            Is.EqualTo(expected)
        );
        Assert.That(nodes.CurrentPosition, Is.Zero);
    }

    [TestCase("AsBoolean", "false", false)]
    [TestCase("AsBoolean", "true", true)]
    [TestCase("AsBoolean", double.NaN, true)]
    [TestCase("AsBoolean", 0.0, false)]
    [TestCase("AsNumber", "INF", double.PositiveInfinity)]
    [TestCase("AsNumber", "-INF", double.NegativeInfinity)]
    [TestCase("AsNumber", "+1", 1.0)]
    [TestCase("AsNumber", "1e2", 100.0)]
    [TestCase("AsString", double.PositiveInfinity, "INF")]
    [TestCase("AsString", double.NegativeInfinity, "-INF")]
    [TestCase("AsString", -0.0, "-0")]
    [TestCase("AsString", 0.0000001, "1E-07")]
    [TestCase("AsString", null, null)]
    [TestCase("AsInteger", -3.5, -4)]
    public void ShouldPreserveModelScalarConversions(string name, object value, object expected)
    {
        var context = CreateBindingContext();
        var type =
            value == null ? XPathResultType.Any : OrigamXsltContext.GetXPathType(value.GetType());
        var function = context.ResolveFunction("test", name, new[] { type });

        Assert.That(function.Invoke(context, new[] { value }, null), Is.EqualTo(expected));
    }

    [TestCase("AsBoolean", "")]
    [TestCase("AsBoolean", "0")]
    [TestCase("AsBoolean", "invalid")]
    [TestCase("AsNumber", "")]
    [TestCase("AsNumber", "invalid")]
    [TestCase("AsNumber", true)]
    public void ShouldPreserveModelConversionFailures(string name, object value)
    {
        var context = CreateBindingContext();
        var function = context.ResolveFunction(
            "test",
            name,
            new[] { OrigamXsltContext.GetXPathType(value.GetType()) }
        );

        Assert.Throws<FormatException>(() => function.Invoke(context, new[] { value }, null));
    }

    [TestCase("AsString", "/ROOT/Value", "16")]
    [TestCase("AsNumber", "/ROOT/Value", 16.0)]
    [TestCase("AsBoolean", "/ROOT/Flag", false)]
    public void ShouldPreserveModelIteratorConsumption(string name, string path, object expected)
    {
        var document = CreateParityDocument();
        var nodes = document.CreateNavigator().Select(path);
        var arguments = new object[] { nodes };
        var context = CreateBindingContext();
        var function = context.ResolveFunction("test", name, new[] { XPathResultType.NodeSet });

        Assert.That(function.Invoke(context, arguments, null), Is.EqualTo(expected));
        Assert.That(nodes.CurrentPosition, Is.EqualTo(1));
        Assert.That(arguments[0], Is.EqualTo(expected));
    }

    [Test]
    public void ShouldPreserveModelNodeAndNavigatorIdentity()
    {
        var document = CreateParityDocument();
        var navigator = document.CreateNavigator();
        var nodes = navigator.Select("/ROOT/Value");
        var context = CreateBindingContext();
        var nodeFunction = context.ResolveFunction(
            "test",
            "PassNodes",
            new[] { XPathResultType.NodeSet }
        );
        var navigatorFunction = context.ResolveFunction(
            "test",
            "PassNavigator",
            new[] { XPathResultType.Navigator }
        );

        Assert.That(nodeFunction.Invoke(context, new object[] { nodes }, null), Is.SameAs(nodes));
        Assert.That(
            navigatorFunction.Invoke(context, new object[] { navigator }, null),
            Is.SameAs(navigator)
        );
        Assert.That(nodes.CurrentPosition, Is.Zero);
    }

    [Test]
    public void ShouldPreserveModelDateTimeArguments()
    {
        var date = new DateTime(2026, 1, 2, 3, 4, 5);
        var context = CreateBindingContext();
        var stringFunction = context.ResolveFunction(
            "test",
            "AsString",
            new[] { XPathResultType.Error }
        );
        var dateFunction = context.ResolveFunction(
            "test",
            "PassDate",
            new[] { XPathResultType.Error }
        );

        Assert.That(
            stringFunction.Invoke(context, new object[] { date }, null),
            Is.EqualTo("2026-01-02T03:04:05")
        );
        Assert.That(dateFunction.Invoke(context, new object[] { date }, null), Is.EqualTo(date));
    }

    [Test]
    public void ShouldPreserveModelObjectStringConversions()
    {
        var context = CreateBindingContext();
        var samples = new (object Value, string Expected)[]
        {
            (12.30m, "12.30"),
            (
                new Guid("f121e5c4-11ad-43eb-8e51-a848b32eb82b"),
                "f121e5c4-11ad-43eb-8e51-a848b32eb82b"
            ),
            (DBNull.Value, ""),
            ('x', "x"),
        };
        foreach (var sample in samples)
        {
            var function = context.ResolveFunction(
                "test",
                "AsString",
                new[] { OrigamXsltContext.GetXPathType(sample.Value.GetType()) }
            );

            Assert.That(
                function.Invoke(context, new[] { sample.Value }, null),
                Is.EqualTo(sample.Expected)
            );
        }
    }

    [TestCase("NodesOnly")]
    [TestCase("DescribeNavigator")]
    public void ShouldNotWrapModelScalarArgumentsInNodes(string name)
    {
        var context = CreateBindingContext();
        var function = context.ResolveFunction("test", name, new[] { XPathResultType.String });

        Assert.Throws<XsltException>(() => function.Invoke(context, new object[] { "text" }, null));
    }

    [TestCase(false)]
    [TestCase(true)]
    public void ShouldPreserveStrictModelNavigatorCasts(bool useDocument)
    {
        var document = CreateParityDocument();
        object argument = useDocument
            ? document
            : document.CreateNavigator().Select("/ROOT/Value[1]");
        var context = CreateBindingContext();
        var argumentType = useDocument ? XPathResultType.Navigator : XPathResultType.NodeSet;
        var function = context.ResolveFunction("test", "PassNavigator", new[] { argumentType });

        Assert.Throws<XsltException>(() => function.Invoke(context, new[] { argument }, null));
    }

    [Test]
    public void ShouldUseLegacyConversionsForModelRegisteredExsltContainers()
    {
        var context = new OrigamXsltContext(
            new NameTable(),
            new[] { new XsltFunctionsDefinition(new ExsltStrings(), "custom", "urn:custom") }
        );
        var function = context.ResolveFunction(
            "custom",
            "encode-uri",
            new[] { XPathResultType.String, XPathResultType.String }
        );

        Assert.That(
            function.Invoke(context, new object[] { "a/b", "false" }, null),
            Is.EqualTo("a/b")
        );
    }

    private static object InvokeExsltConversion(string name, object value, XPathResultType type)
    {
        var context = new OrigamXsltContext(
            new NameTable(),
            Array.Empty<XsltFunctionsDefinition>()
        );
        if (name == "AsBoolean")
        {
            var function = context.ResolveFunction(
                "str",
                "encode-uri",
                new[] { XPathResultType.String, type }
            );
            return (string)function.Invoke(context, new object[] { "a/b", value }, null) == "a%2Fb";
        }
        if (name == "AsNumber")
        {
            var function = context.ResolveFunction(
                "math",
                "power",
                new[] { type, XPathResultType.Number }
            );
            return function.Invoke(context, new object[] { value, 1.0 }, null);
        }
        var stringFunction = context.ResolveFunction(
            "str",
            "replace",
            new[] { type, XPathResultType.String, XPathResultType.String }
        );
        return stringFunction.Invoke(
            context,
            new object[] { value, "unmatchable-marker", "" },
            null
        );
    }

    [TestCase("str:encode-uri('a/b', 'false')")]
    [TestCase("str:encode-uri('a/b', '0')")]
    [TestCase("str:encode-uri('a/b', '')")]
    [TestCase("str:encode-uri('a/b', 0 div 0)")]
    [TestCase("str:encode-uri('a/b', /ROOT/Empty)")]
    [TestCase("str:encode-uri('a/b', /ROOT/Missing)")]
    [TestCase("str:encode-uri('a/b', test:EmptyFragment())")]
    [TestCase("math:abs(true())")]
    [TestCase("math:abs('')")]
    [TestCase("math:abs('invalid')")]
    [TestCase("math:abs('+1')")]
    [TestCase("math:abs('1e2')")]
    [TestCase("math:abs('INF')")]
    [TestCase("math:abs('Infinity')")]
    [TestCase("math:abs('-Infinity')")]
    [TestCase("math:abs('1e500')")]
    [TestCase("math:abs(/ROOT/Missing)")]
    [TestCase("math:abs(/ROOT/Value)")]
    [TestCase("str2:uppercase(true())")]
    [TestCase("str2:uppercase(1 div 0)")]
    [TestCase("str2:uppercase(-1 div 0)")]
    [TestCase("str2:uppercase(0 div 0)")]
    [TestCase("str2:uppercase(-0)")]
    [TestCase("str2:uppercase(0.0000001)")]
    [TestCase("str2:uppercase(1.2345678901234567)")]
    [TestCase("str2:uppercase(1000000000000000000000)")]
    [TestCase("str2:uppercase(test:SmallestNumber())")]
    [TestCase("str2:uppercase(test:LargestNumber())")]
    [TestCase("str2:uppercase(test:RoundingSensitiveNumber())")]
    [TestCase("str:padding(3.5)")]
    [TestCase("str:padding(2.5)")]
    [TestCase("test:DescribeNavigator(test:EmptyFragment())")]
    [TestCase("count(set:distinct('text'))")]
    [TestCase("count(set:distinct(123))")]
    [TestCase("count(set:distinct(test:EmptyFragment()))")]
    [TestCase("math:sqrt('invalid')")]
    [TestCase("math:sqrt(/ROOT/Missing)")]
    [TestCase("str:padding(3.5, 'x')")]
    public void ShouldMatchXsltArgumentConversions(string xpath)
    {
        var document = CreateParityDocument();
        var navigator = document.CreateNavigator();
        var expression = navigator.Compile($"string({xpath})");
        expression.SetContext(CreateBindingContext());
        var definitions = new[]
        {
            new XsltFunctionsDefinition(new BindingFunctions(), "test", "urn:test"),
        };

        Assert.That(
            navigator.Evaluate(expression),
            Is.EqualTo(EvaluateInXslt(document, xpath, definitions))
        );
    }

    [TestCase("date:Date('2026-01-02T03:04:05')")]
    [TestCase("date:date('2026-01-02T03:04:05')")]
    [TestCase("date:DateTime('2026-01-02T03:04:05')")]
    [TestCase("date:date-time('2026-01-02T03:04:05')")]
    [TestCase("date:Year('2026-01-02T03:04:05')")]
    [TestCase("date:year('2026-01-02T03:04:05')")]
    [TestCase("math:Sqrt(16)")]
    [TestCase("math:sqrt(16)")]
    [TestCase("regexp:Test('abc', 'b')")]
    [TestCase("regexp:test('ABC', 'b', 'i')")]
    [TestCase("count(str:Split('a b c'))")]
    [TestCase("count(str:split('a,b,c', ','))")]
    [TestCase("count(set:Distinct(/ROOT/Value))")]
    [TestCase("count(set:distinct(/ROOT/Value))")]
    [TestCase("count(random:randomSequence(3))")]
    [TestCase("count(random:random-sequence(3, 0.5))")]
    [TestCase("date2:day-name('2026-01-02T03:04:05', 'en-US')")]
    [TestCase("math2:Avg(/ROOT/Value)")]
    [TestCase("math2:avg(/ROOT/Value)")]
    [TestCase("count(regexp2:Tokenize('abc', 'b'))")]
    [TestCase("count(regexp2:tokenize('ABC', 'b', 'i'))")]
    [TestCase("set2:Subset(/ROOT/Value[1], /ROOT/Value)")]
    [TestCase("set2:subset(/ROOT/Value[1], /ROOT/Value)")]
    [TestCase("str2:Uppercase('abc')")]
    [TestCase("str2:uppercase('abc')")]
    [TestCase("dyn2:Evaluate(/ROOT, 'count(Value)')")]
    [TestCase("dyn2:evaluate(/ROOT, 'count(Value)', '')")]
    public void ShouldPreserveEvaluationOfExsltAliasesAndOverloads(string xpath)
    {
        var document = CreateParityDocument();
        var navigator = document.CreateNavigator();
        var originalExpression = navigator.Compile($"string({xpath})");
        originalExpression.SetContext(new ExsltContext(new NameTable()));
        var expression = navigator.Compile($"string({xpath})");
        expression.SetContext(
            new OrigamXsltContext(new NameTable(), Array.Empty<XsltFunctionsDefinition>())
        );

        Assert.That(
            navigator.Evaluate(expression),
            Is.EqualTo(navigator.Evaluate(originalExpression))
        );
        Assert.That(navigator.Evaluate(expression), Is.EqualTo(EvaluateInXslt(document, xpath)));
    }

    [TestCase("str:Padding(3)", "   ")]
    [TestCase("str:padding(3, 'x')", "xxx")]
    public void ShouldConvertIntegerOverloadsUnsupportedByOriginalResolver(
        string xpath,
        string expected
    )
    {
        var document = CreateParityDocument();
        var navigator = document.CreateNavigator();
        var originalExpression = navigator.Compile(xpath);
        originalExpression.SetContext(new ExsltContext(new NameTable()));
        Assert.Catch<XPathException>(() => navigator.Evaluate(originalExpression));
        var expression = navigator.Compile(xpath);
        expression.SetContext(
            new OrigamXsltContext(new NameTable(), Array.Empty<XsltFunctionsDefinition>())
        );

        Assert.That(navigator.Evaluate(expression), Is.EqualTo(expected));
        Assert.That(EvaluateInXslt(document, xpath), Is.EqualTo(expected));
    }

    [TestCase("/ROOT/Missing")]
    [TestCase("/ROOT/Value")]
    public void ShouldRejectEmptyOrMultipleNodesForNavigatorArguments(string path)
    {
        string xpath = $"test:DescribeNavigator({path})";
        var document = CreateParityDocument();
        var navigator = document.CreateNavigator();
        var expression = navigator.Compile(xpath);
        expression.SetContext(CreateBindingContext());
        var definitions = new[]
        {
            new XsltFunctionsDefinition(new BindingFunctions(), "test", "urn:test"),
        };

        Assert.Catch<XPathException>(() => navigator.Evaluate(expression));
        Assert.Catch<XsltException>(() => EvaluateInXslt(document, xpath, definitions));
    }

    [Test]
    public void ShouldCreateFunctionContainersForEachTransformation()
    {
        var engine = new RecordingXsltEngine(CreateStatefulDefinitions());
        var stylesheet = StatefulStylesheet("concat(state:Snapshot(), '|', state:Snapshot())");

        Assert.That(RunTransformation(engine, stylesheet, "first"), Is.EqualTo("first:1|first:2"));
        Assert.That(
            RunTransformation(engine, stylesheet, "second"),
            Is.EqualTo("second:1|second:2")
        );
        var calls = engine.Calls.ToArray();
        Assert.That(calls, Has.Length.EqualTo(2));
        foreach (
            var definition in ExsltFunctionContainerFactory
                .Create()
                .Concat(CreateStatefulDefinitions())
        )
        {
            Assert.That(
                calls[0].GetExtensionObject(definition.NameSpaceUri),
                Is.Not.SameAs(calls[1].GetExtensionObject(definition.NameSpaceUri)),
                definition.NameSpacePrefix
            );
        }
    }

    [Test]
    public async Task ShouldIsolateTransactionsInConcurrentTransformations()
    {
        using var barrier = new Barrier(2);
        var engine = new RecordingXsltEngine(CreateStatefulDefinitions(barrier));
        var stylesheet = StatefulStylesheet("state:Snapshot()");
        var results = await Task.WhenAll(
            RunOnDedicatedThread("first"),
            RunOnDedicatedThread("second")
        );

        Assert.That(results, Is.EqualTo(new[] { "first:1", "second:1" }));

        Task<string> RunOnDedicatedThread(string transactionId)
        {
            return Task.Factory.StartNew(
                () =>
                {
                    Assert.That(Thread.CurrentThread.IsThreadPoolThread, Is.False);
                    return RunTransformation(engine, stylesheet, transactionId);
                },
                CancellationToken.None,
                TaskCreationOptions.LongRunning,
                TaskScheduler.Default
            );
        }
    }

    private static IEnumerable<XsltFunctionsDefinition> CreateStatefulDefinitions(
        Barrier barrier = null
    )
    {
        yield return new XsltFunctionsDefinition(
            new StatefulFunctions(barrier),
            "state",
            "urn:state"
        );
    }

    private static string RunTransformation(
        CompiledXsltEngine engine,
        string stylesheet,
        string transactionId
    )
    {
        return engine
            .Transform(new XmlContainer("<ROOT />"), stylesheet, null, transactionId, null, false)
            .Xml.DocumentElement.InnerText;
    }

    private static string StatefulStylesheet(string expression)
    {
        var stylesheet = new XmlDocument();
        stylesheet.LoadXml(
            "<xsl:stylesheet xmlns:xsl='http://www.w3.org/1999/XSL/Transform' xmlns:state='urn:state' version='1.0'><xsl:template match='/'><result><xsl:value-of /></result></xsl:template></xsl:stylesheet>"
        );
        ((XmlElement)stylesheet.GetElementsByTagName("xsl:value-of")[0]).SetAttribute(
            "select",
            expression
        );
        return stylesheet.OuterXml;
    }

    public class RecordingXsltEngine : CompiledXsltEngine
    {
        public RecordingXsltEngine(IEnumerable<XsltFunctionsDefinition> definitions)
            : base(definitions) { }

        public ConcurrentBag<XsltArgumentList> Calls { get; } = new();

        public override void Transform(
            object engine,
            XsltArgumentList arguments,
            XPathDocument source,
            IXmlContainer result
        )
        {
            Calls.Add(arguments);
            base.Transform(engine, arguments, source, result);
        }
    }

    public class StatefulFunctions : AbstractOrigamDependentXsltFunctionContainer
    {
        private readonly Barrier barrier;
        private int count;

        public StatefulFunctions(Barrier barrier)
        {
            this.barrier = barrier;
        }

        public string Snapshot()
        {
            if (barrier != null)
            {
                Assert.That(barrier.SignalAndWait(TimeSpan.FromSeconds(10)), Is.True);
            }
            return $"{TransactionId}:{Interlocked.Increment(ref count)}";
        }
    }

    private static XmlDocument CreateParityDocument()
    {
        var document = new XmlDocument();
        document.LoadXml(
            "<ROOT><Empty/><Value>16</Value><Value>25</Value><Value>16</Value><Text>abc</Text><Flag>false</Flag></ROOT>"
        );
        return document;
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

        public bool AsBoolean(bool value) => value;

        public double AsNumber(double value) => value;

        public double SmallestNumber() => double.Epsilon;

        public double LargestNumber() => double.MaxValue;

        public XPathNodeIterator PassNodes(XPathNodeIterator nodes) => nodes;

        public XPathNavigator PassNavigator(XPathNavigator navigator) => navigator;

        public DateTime PassDate(DateTime value) => value;

        public double RoundingSensitiveNumber() => -1.2850835113639885E+238;

        public string AsString(string value) => value;

        public int AsInteger(int value) => value;

        public string DescribeNavigator(XPathNavigator value) => $"{value.NodeType}:{value.Value}";

        public string DescribeNodes(XPathNodeIterator values)
        {
            var nodes = new List<string>();
            while (values.MoveNext())
            {
                nodes.Add($"{values.Current.NodeType}:{values.Current.Value}");
            }
            return string.Join("|", nodes);
        }

        public XPathNavigator EmptyFragment() =>
            new XmlDocument().CreateDocumentFragment().CreateNavigator();

        public string NullDefault(string value = null) => value ?? "null";

        public string MissingDefault([Optional] object value)
        {
            return ReferenceEquals(value, Missing.Value) ? "missing" : "supplied";
        }
    }

    private static string EvaluateInXslt(
        XmlDocument document,
        string xpath,
        IEnumerable<XsltFunctionsDefinition> modelFunctions = null
    )
    {
        var stylesheet = new XmlDocument();
        stylesheet.LoadXml(
            "<xsl:stylesheet xmlns:xsl='http://www.w3.org/1999/XSL/Transform' version='1.0'>"
                + "<xsl:output method='text'/><xsl:template match='/'>"
                + "<xsl:value-of/></xsl:template></xsl:stylesheet>"
        );
        var arguments = new XsltArgumentList();
        foreach (
            var definition in ExsltFunctionContainerFactory.Create(
                modelFunctions ?? Array.Empty<XsltFunctionsDefinition>()
            )
        )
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
