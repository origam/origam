using System.Collections.Generic;
using Mvp.Xml.Exslt;

namespace Origam.Rule.XsltFunctions;

public static class ExsltFunctionContainerFactory
{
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
