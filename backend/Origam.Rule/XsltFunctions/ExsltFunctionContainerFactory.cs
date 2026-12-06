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
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Xml;
using Mvp.Xml.Exslt;

namespace Origam.Rule.XsltFunctions;

public static class ExsltFunctionContainerFactory
{
    /// <summary>
    /// Combines EXSLT and model functions, rejecting duplicate prefixes and namespace URIs.
    /// </summary>
    public static IReadOnlyList<XsltFunctionsDefinition> Create(
        IEnumerable<XsltFunctionsDefinition> modelFunctions
    )
    {
        var definitions = Create().Concat(modelFunctions).ToList();
        var prefixes = new HashSet<string>(StringComparer.Ordinal) { "xml", "xmlns" };
        var namespaceUris = new HashSet<string>(StringComparer.Ordinal)
        {
            "http://www.w3.org/XML/1998/namespace",
            "http://www.w3.org/2000/xmlns/",
            "http://www.w3.org/1999/XSL/Transform",
        };
        foreach (var definition in definitions)
        {
            XmlConvert.VerifyNCName(definition.NameSpacePrefix);
            ArgumentException.ThrowIfNullOrEmpty(definition.NameSpaceUri, nameof(modelFunctions));
            if (!prefixes.Add(definition.NameSpacePrefix))
            {
                throw new ArgumentException(
                    string.Format(
                        CultureInfo.CurrentCulture,
                        Strings.XsltFunctionNamespacePrefixCollision,
                        definition.NameSpacePrefix
                    ),
                    nameof(modelFunctions)
                );
            }
            if (!namespaceUris.Add(definition.NameSpaceUri))
            {
                throw new ArgumentException(
                    string.Format(
                        CultureInfo.CurrentCulture,
                        Strings.XsltFunctionNamespaceUriCollision,
                        definition.NameSpaceUri
                    ),
                    nameof(modelFunctions)
                );
            }
        }
        return definitions;
    }

    public static IEnumerable<XsltFunctionsDefinition> Create()
    {
        return new[]
        {
            new XsltFunctionsDefinition(
                new ExsltDatesAndTimes(),
                "date",
                ExsltNamespaces.DatesAndTimes
            ),
            new XsltFunctionsDefinition(new ExsltStrings(), "str", ExsltNamespaces.Strings),
            new XsltFunctionsDefinition(
                new ExsltRegularExpressions(),
                "regexp",
                ExsltNamespaces.RegularExpressions
            ),
            new XsltFunctionsDefinition(new ExsltMath(), "math", ExsltNamespaces.Math),
            new XsltFunctionsDefinition(new ExsltRandom(), "random", ExsltNamespaces.Random),
            new XsltFunctionsDefinition(new ExsltSets(), "set", ExsltNamespaces.Sets),
            new XsltFunctionsDefinition(
                new GdnDatesAndTimes(),
                "date2",
                ExsltNamespaces.GdnDatesAndTimes
            ),
            new XsltFunctionsDefinition(new GdnMath(), "math2", ExsltNamespaces.GdnMath),
            new XsltFunctionsDefinition(
                new GdnRegularExpressions(),
                "regexp2",
                ExsltNamespaces.GdnRegularExpressions
            ),
            new XsltFunctionsDefinition(new GdnSets(), "set2", ExsltNamespaces.GdnSets),
            new XsltFunctionsDefinition(new GdnStrings(), "str2", ExsltNamespaces.GdnStrings),
            new XsltFunctionsDefinition(new GdnDynamic(), "dyn2", ExsltNamespaces.GdnDynamic),
        };
    }
}
