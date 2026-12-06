#region license
/*
Copyright 2005 - 2021 Advantage Solutions, s. r. o.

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
using System.Reflection;
using System.Xml;
using System.Xml.XPath;
using System.Xml.Xsl;
using Origam.Rule.XsltFunctions;

namespace Origam.Rule.Xslt;

public class OrigamXsltContext : XsltContext
{
    private readonly Dictionary<string, object> functionContainers;
    private readonly HashSet<string> modelNamespaces;

    public static OrigamXsltContext Create(XmlNameTable nameTable, string transactionId)
    {
        var functionContainers = XsltFunctionContainerFactory.Create(transactionId);
        return new OrigamXsltContext(nameTable, functionContainers);
    }

    public OrigamXsltContext(
        XmlNameTable nt,
        IEnumerable<XsltFunctionsDefinition> xsltFunctionsDefinitions
    )
        : base((NameTable)nt)
    {
        var modelFunctions = xsltFunctionsDefinitions.ToList();
        modelNamespaces = new HashSet<string>(
            modelFunctions.Select(definition => definition.NameSpaceUri),
            StringComparer.Ordinal
        );
        functionContainers = new Dictionary<string, object>(StringComparer.Ordinal);
        foreach (
            var xsltFunctionsDefinition in ExsltFunctionContainerFactory.Create(modelFunctions)
        )
        {
            AddNamespace(
                xsltFunctionsDefinition.NameSpacePrefix,
                xsltFunctionsDefinition.NameSpaceUri
            );
            functionContainers.Add(
                xsltFunctionsDefinition.NameSpaceUri,
                xsltFunctionsDefinition.Container
            );
        }
    }

    public override bool Whitespace
    {
        get { return false; }
    }

    public override int CompareDocument(string baseUri, string nextbaseUri)
    {
        return 0;
    }

    public override bool PreserveWhitespace(XPathNavigator node)
    {
        return false;
    }

    public override IXsltContextFunction ResolveFunction(
        string prefix,
        string name,
        XPathResultType[] argTypes
    )
    {
        string namespaceUri = LookupNamespace(prefix);
        if (namespaceUri != null && functionContainers.TryGetValue(namespaceUri, out var container))
        {
            bool isModelFunction = modelNamespaces.Contains(namespaceUri);
            MethodInfo method = FindBestMethod(
                container.GetType().GetMethods(),
                name,
                argTypes,
                isModelFunction
            );
            if (method != null)
            {
                return new FuncExtension(container, method, isModelFunction);
            }
        }
        throw new XsltException(
            string.Format(
                CultureInfo.CurrentCulture,
                Strings.XsltFunctionNoMatchingOverload,
                prefix,
                name,
                argTypes.Length
            )
        );
    }

    public override IXsltContextVariable ResolveVariable(string prefix, string name)
    {
        return null;
    }

    #region private functions
    private static MethodInfo FindBestMethod(
        MethodInfo[] methods,
        string name,
        XPathResultType[] argTypes,
        bool isModelFunction
    )
    {
        MethodInfo bestMethod = null;
        int bestConversionCost = int.MaxValue;
        int bestOmittedCount = int.MaxValue;
        bool ambiguous = false;
        foreach (MethodInfo method in methods)
        {
            if (
                !method.IsPublic
                || method.ContainsGenericParameters
                || (
                    !string.Equals(name, method.Name, StringComparison.Ordinal)
                    && !string.Equals(
                        name,
                        method.GetCustomAttribute<XsltFunctionAttribute>()?.XsltName,
                        StringComparison.Ordinal
                    )
                )
            )
            {
                continue;
            }
            if (IsHiddenByDerivedMethod(method, methods))
            {
                continue;
            }
            ParameterInfo[] parameters = method.GetParameters();
            int minimumCount = GetMinimumArgumentCount(parameters);
            if (argTypes.Length < minimumCount || argTypes.Length > parameters.Length)
            {
                continue;
            }
            int conversionCost = 0;
            bool compatible = true;
            for (int i = 0; i < argTypes.Length; i++)
            {
                int cost = GetConversionCost(
                    argTypes[i],
                    parameters[i].ParameterType,
                    isModelFunction
                );
                if (cost < 0)
                {
                    compatible = false;
                    break;
                }
                conversionCost += cost;
            }
            if (!compatible)
            {
                continue;
            }
            // Prefer exact XPath types, then fewer omitted optional parameters.
            // Equal candidates are ambiguous rather than depending on reflection order.
            int omittedCount = parameters.Length - argTypes.Length;
            if (
                conversionCost < bestConversionCost
                || (conversionCost == bestConversionCost && omittedCount < bestOmittedCount)
            )
            {
                bestMethod = method;
                bestConversionCost = conversionCost;
                bestOmittedCount = omittedCount;
                ambiguous = false;
            }
            else if (conversionCost == bestConversionCost && omittedCount == bestOmittedCount)
            {
                ambiguous = true;
            }
        }
        if (ambiguous)
        {
            throw new XsltException(
                string.Format(
                    CultureInfo.CurrentCulture,
                    Strings.XsltFunctionAmbiguousOverload,
                    name
                )
            );
        }
        return bestMethod;
    }

    private static bool IsHiddenByDerivedMethod(MethodInfo method, MethodInfo[] methods)
    {
        ParameterInfo[] parameters = method.GetParameters();
        foreach (MethodInfo other in methods)
        {
            if (
                other.Name != method.Name
                || !other.DeclaringType.IsSubclassOf(method.DeclaringType)
            )
            {
                continue;
            }
            ParameterInfo[] otherParameters = other.GetParameters();
            if (otherParameters.Length != parameters.Length)
            {
                continue;
            }
            bool sameSignature = true;
            for (int i = 0; i < parameters.Length; i++)
            {
                if (parameters[i].ParameterType != otherParameters[i].ParameterType)
                {
                    sameSignature = false;
                    break;
                }
            }
            if (sameSignature)
            {
                return true;
            }
        }
        return false;
    }

    private static int GetMinimumArgumentCount(ParameterInfo[] parameters)
    {
        int count = parameters.Length;
        while (count > 0 && parameters[count - 1].IsOptional)
        {
            count--;
        }
        return count;
    }

    private static int GetConversionCost(
        XPathResultType argumentType,
        Type parameterType,
        bool isModelFunction
    )
    {
        if (
            (!isModelFunction && argumentType == XPathResultType.Error)
            || parameterType.IsByRef
            || parameterType.IsPointer
        )
        {
            return -1;
        }
        if (parameterType == typeof(object))
        {
            return argumentType == XPathResultType.Any ? 0 : 2;
        }
        bool isNodeSet = parameterType == typeof(XPathNodeIterator);
        bool isNavigator =
            parameterType == typeof(XPathNavigator) || parameterType == typeof(IXPathNavigable);
        TypeCode typeCode = Type.GetTypeCode(parameterType);
        bool isScalar =
            typeCode == TypeCode.String
            || typeCode == TypeCode.Boolean
            || (typeCode >= TypeCode.SByte && typeCode <= TypeCode.Decimal);
        if (!isNodeSet && !isNavigator && !isScalar)
        {
            XPathResultType legacyType = GetXPathType(parameterType);
            if (
                isModelFunction
                && (legacyType == XPathResultType.Any || legacyType == XPathResultType.Error)
            )
            {
                return argumentType == legacyType ? 0 : 3;
            }
            return -1;
        }
        if (argumentType == XPathResultType.Any)
        {
            return 3;
        }
        XPathResultType parameterXPathType = GetXPathType(parameterType);
        if (argumentType == parameterXPathType)
        {
            return 0;
        }
        // XSLT also allows scalar values to be wrapped in result tree fragments.
        return 1;
    }

    public static XPathResultType GetXPathType(Type type)
    {
        switch (Type.GetTypeCode(type))
        {
            case TypeCode.String:
            {
                return XPathResultType.String;
            }
            case TypeCode.Boolean:
            {
                return XPathResultType.Boolean;
            }
            case TypeCode.Object:
            {
                if (
                    typeof(XPathNavigator).IsAssignableFrom(type)
                    || typeof(IXPathNavigable).IsAssignableFrom(type)
                )
                {
                    return XPathResultType.Navigator;
                }
                if (typeof(XPathNodeIterator).IsAssignableFrom(type))
                {
                    return XPathResultType.NodeSet;
                }
                // [....]: It be better to check that type is realy object and otherwise return XPathResultType.Error
                return XPathResultType.Any;
            }

            case TypeCode.DateTime:
            {
                return XPathResultType.Error;
            }
            default: /* all numeric types */
            {
                return XPathResultType.Number;
            }
        }
    }

    private class FuncExtension : XsltFunctionImpl
    {
        private object extension;
        private MethodInfo method;
        private TypeCode[] typeCodes;
        private readonly ParameterInfo[] parameters;
        private readonly bool isModelFunction;

        public FuncExtension(object extension, MethodInfo method, bool isModelFunction)
        {
            System.Diagnostics.Debug.Assert(extension != null);
            System.Diagnostics.Debug.Assert(method != null);
            this.extension = extension;
            this.method = method;
            this.isModelFunction = isModelFunction;
            XPathResultType returnType = GetXPathType(method.ReturnType);
            parameters = method.GetParameters();
            int minArgs = GetMinimumArgumentCount(parameters);
            int maxArgs = parameters.Length;
            this.typeCodes = new TypeCode[parameters.Length];
            XPathResultType[] argTypes = new XPathResultType[parameters.Length];
            for (int i = 0; i < parameters.Length; i++)
            {
                typeCodes[i] = Type.GetTypeCode(parameters[i].ParameterType);
                argTypes[i] = GetXPathType(parameters[i].ParameterType);
            }
            base.Init(minArgs, maxArgs, returnType, argTypes);
        }

        public override object Invoke(
            XsltContext xsltContext,
            object[] args,
            XPathNavigator docContext
        )
        {
            if (args.Length < Minargs || args.Length > Maxargs)
            {
                throw new XsltException(
                    string.Format(
                        CultureInfo.CurrentCulture,
                        Strings.XsltFunctionArgumentCount,
                        method.Name,
                        Minargs,
                        Maxargs,
                        args.Length
                    )
                );
            }
            var invocationArguments = new object[parameters.Length];
            for (int i = 0; i < args.Length; i++)
            {
                if (isModelFunction)
                {
                    // Model functions retain their original CLR/XML conversions and argument mutation.
                    args[i] = ConvertModelArgument(args[i], ArgTypes[i], typeCodes[i]);
                    invocationArguments[i] = args[i];
                }
                else
                {
                    invocationArguments[i] = ConvertToXPathType(args[i], ArgTypes[i], typeCodes[i]);
                }
            }
            for (int i = args.Length; i < parameters.Length; i++)
            {
                invocationArguments[i] = parameters[i].HasDefaultValue
                    ? parameters[i].DefaultValue
                    : Type.Missing;
            }
            return method.Invoke(extension, invocationArguments);
        }
    }

    private abstract class XsltFunctionImpl : IXsltContextFunction
    {
        private int minargs;
        private int maxargs;
        private XPathResultType returnType;
        private XPathResultType[] argTypes;

        public XsltFunctionImpl() { }

        public XsltFunctionImpl(
            int minArgs,
            int maxArgs,
            XPathResultType returnType,
            XPathResultType[] argTypes
        )
        {
            this.Init(minArgs, maxArgs, returnType, argTypes);
        }

        protected void Init(
            int minArgs,
            int maxArgs,
            XPathResultType returnType,
            XPathResultType[] argTypes
        )
        {
            this.minargs = minArgs;
            this.maxargs = maxArgs;
            this.returnType = returnType;
            this.argTypes = argTypes;
        }

        public int Minargs
        {
            get { return this.minargs; }
        }
        public int Maxargs
        {
            get { return this.maxargs; }
        }
        public XPathResultType ReturnType
        {
            get { return this.returnType; }
        }
        public XPathResultType[] ArgTypes
        {
            get { return this.argTypes; }
        }
        public abstract object Invoke(
            XsltContext xsltContext,
            object[] args,
            XPathNavigator docContext
        );

        private static string ModelIteratorToString(XPathNodeIterator iterator)
        {
            return iterator.MoveNext() ? iterator.Current.Value : string.Empty;
        }

        protected static object ConvertModelArgument(
            object argument,
            XPathResultType type,
            TypeCode typeCode
        )
        {
            switch (type)
            {
                case XPathResultType.String:
                {
                    if (typeCode == TypeCode.String)
                    {
                        return argument is XPathNodeIterator strings
                            ? ModelIteratorToString(strings)
                            : XmlTools.ConvertToString(argument);
                    }
                    return argument as XPathNavigator
                        ?? throw new XsltException(Strings.XsltModelNavigatorArgumentExpected);
                }
                case XPathResultType.Number:
                {
                    string text;
                    if (argument is XPathNodeIterator numbers)
                    {
                        text = ModelIteratorToString(numbers);
                    }
                    else if (argument is XPathNavigator navigator)
                    {
                        text = navigator.ToString();
                    }
                    else
                    {
                        text = XmlTools.ConvertToString(argument);
                    }
                    return Convert.ChangeType(
                        XmlConvert.ToDouble(text),
                        typeCode,
                        CultureInfo.InvariantCulture
                    );
                }
                case XPathResultType.Boolean:
                {
                    if (argument is XPathNodeIterator booleans)
                    {
                        return Convert.ToBoolean(
                            ModelIteratorToString(booleans),
                            CultureInfo.InvariantCulture
                        );
                    }
                    if (argument is XPathNavigator booleanNode)
                    {
                        return Convert.ToBoolean(
                            booleanNode.ToString(),
                            CultureInfo.InvariantCulture
                        );
                    }
                    return Convert.ToBoolean(argument, CultureInfo.InvariantCulture);
                }
                case XPathResultType.NodeSet:
                    return argument as XPathNodeIterator
                        ?? throw new XsltException(Strings.XsltModelNodeSetArgumentExpected);
                default:
                    return argument;
            }
        }

        public static XPathNodeIterator ToIterator(object argument)
        {
            if (argument is XPathNodeIterator iterator)
            {
                return iterator.Clone();
            }
            return ToNavigator(argument).Select(".");
        }

        public static XPathNavigator ToNavigator(object argument)
        {
            if (argument is XPathNavigator navigator)
            {
                return navigator.Clone();
            }
            if (argument is IXPathNavigable navigable)
            {
                return navigable.CreateNavigator();
            }
            if (argument is XPathNodeIterator iterator)
            {
                var nodes = iterator.Clone();
                if (nodes.Count != 1 || !nodes.MoveNext())
                {
                    throw new XsltException(Strings.XsltFunctionSingleNodeArgumentExpected);
                }
                return nodes.Current.Clone();
            }
            // XSLT wraps scalar extension arguments in result tree fragments.
            var fragment = new XmlDocument().CreateDocumentFragment();
            fragment.InnerText = ToString(argument);
            return fragment.CreateNavigator();
        }

        public static string ToString(object argument)
        {
            if (argument == null)
            {
                return string.Empty;
            }
            if (argument is string text)
            {
                return text;
            }
            if (argument is XPathNodeIterator nodes)
            {
                var iterator = nodes.Clone();
                return iterator.MoveNext() ? iterator.Current.Value : string.Empty;
            }
            if (argument is IXPathNavigable navigable)
            {
                return navigable.CreateNavigator().Value;
            }
            if (argument is bool boolean)
            {
                return boolean ? "true" : "false";
            }
            return FormatNumber(Convert.ToDouble(argument, CultureInfo.InvariantCulture));
        }

        private static readonly Func<double, string> numberFormatter = CreateNumberFormatter();

        private static Func<double, string> CreateNumberFormatter()
        {
            // Generated XSLT code uses this public runtime entry point. It is not in
            // the reference assemblies, so bind once and avoid per-value reflection.
            var runtimeType = typeof(XslCompiledTransform).Assembly.GetType(
                "System.Xml.Xsl.Runtime.XsltConvert",
                throwOnError: true
            );
            var method = runtimeType.GetMethod(
                "ToString",
                BindingFlags.Public | BindingFlags.Static,
                binder: null,
                types: new[] { typeof(double) },
                modifiers: null
            ) ?? throw new MissingMethodException(runtimeType.FullName, "ToString(double)");
            return method.CreateDelegate<Func<double, string>>();
        }

        private static string FormatNumber(double number)
        {
            if (double.IsNaN(number))
            {
                return "NaN";
            }
            if (number == 0)
            {
                return "0";
            }
            if (double.IsPositiveInfinity(number))
            {
                return "Infinity";
            }
            if (double.IsNegativeInfinity(number))
            {
                return "-Infinity";
            }
            return numberFormatter(number);
        }

        public static bool ToBoolean(object argument)
        {
            if (argument is bool boolean)
            {
                return boolean;
            }
            if (argument is string text)
            {
                return text.Length != 0;
            }
            if (argument is XPathNodeIterator nodes)
            {
                return nodes.Clone().MoveNext();
            }
            if (argument is IXPathNavigable)
            {
                return true;
            }
            double number = Convert.ToDouble(argument, CultureInfo.InvariantCulture);
            return number != 0 && !double.IsNaN(number);
        }

        public static double ToNumber(object argument)
        {
            if (
                argument == null
                || argument is string
                || argument is XPathNodeIterator
                || argument is IXPathNavigable
            )
            {
                string text = ToString(argument);
                // Match XslCompiledTransform's numeric argument conversion. Invalid strings
                // become NaN; signed and exponential numeric forms are accepted. Infinite
                // strings and numeric string overflow become NaN as well.
                if (
                    !double.TryParse(
                        text,
                        NumberStyles.Float,
                        CultureInfo.InvariantCulture,
                        out double number
                    ) || double.IsInfinity(number)
                )
                {
                    return double.NaN;
                }
                return number;
            }
            return Convert.ToDouble(argument, CultureInfo.InvariantCulture);
        }

        private static object ToNumeric(object argument, TypeCode typeCode)
        {
            return Convert.ChangeType(ToNumber(argument), typeCode, CultureInfo.InvariantCulture);
        }

        public static object ConvertToXPathType(object val, XPathResultType xt, TypeCode typeCode)
        {
            switch (xt)
            {
                case XPathResultType.String:
                {
                    // Unfortunately XPathResultType.String == XPathResultType.Navigator (This is wrong but cant be changed in Everett)
                    // Fortunately we have typeCode hare so let's discriminate by typeCode
                    if (typeCode == TypeCode.String)
                    {
                        return ToString(val);
                    }

                    return ToNavigator(val);
                }

                case XPathResultType.Number:
                {
                    return ToNumeric(val, typeCode);
                }
                case XPathResultType.Boolean:
                {
                    return ToBoolean(val);
                }
                case XPathResultType.NodeSet:
                {
                    return ToIterator(val);
                }
                case XPathResultType.Any:
                case XPathResultType.Error:
                {
                    return val;
                }
                default:
                {
                    System.Diagnostics.Debug.Assert(false, "unexpected XPath type");
                    return val;
                }
            }
        }
    }
    #endregion
}
