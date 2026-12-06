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
using System.Reflection;
using System.Xml;
using System.Xml.XPath;
using System.Xml.Xsl;
using Origam.Rule.XsltFunctions;

namespace Origam.Rule.Xslt;

public class OrigamXsltContext : XsltContext
{
    private readonly Dictionary<string, object> functionContainers;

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
        functionContainers = new Dictionary<string, object>(StringComparer.Ordinal);
        foreach (
            var xsltFunctionsDefinition in ExsltFunctionContainerFactory.Create(
                xsltFunctionsDefinitions
            )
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
            MethodInfo method = FindBestMethod(container.GetType().GetMethods(), name, argTypes);
            if (method != null)
            {
                return new FuncExtension(container, method);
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
        XPathResultType[] argTypes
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
                int cost = GetConversionCost(argTypes[i], parameters[i].ParameterType);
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

    private static int GetConversionCost(XPathResultType argumentType, Type parameterType)
    {
        if (parameterType.IsByRef || parameterType.IsPointer)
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
        if (isScalar && argumentType != XPathResultType.Error)
        {
            return 1;
        }
        return -1;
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

        public FuncExtension(object extension, MethodInfo method)
        {
            System.Diagnostics.Debug.Assert(extension != null);
            System.Diagnostics.Debug.Assert(method != null);
            this.extension = extension;
            this.method = method;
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
                invocationArguments[i] = ConvertToXPathType(args[i], ArgTypes[i], typeCodes[i]);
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

        // static helper methods:
        public static XPathNodeIterator ToIterator(object argument)
        {
            XPathNodeIterator it = argument as XPathNodeIterator;
            if (it == null)
            {
                throw new XsltException("Can't convert to nodeset");
            }
            return it;
        }

        public static XPathNavigator ToNavigator(object argument)
        {
            XPathNavigator nav = argument as XPathNavigator;
            if (nav == null)
            {
                throw new XsltException("Can't convert to navigator.");
            }
            return nav;
        }

        private static string IteratorToString(XPathNodeIterator it)
        {
            System.Diagnostics.Debug.Assert(it != null);
            if (it.MoveNext())
            {
                return it.Current.Value;
            }
            return string.Empty;
        }

        public static string ToString(object argument)
        {
            XPathNodeIterator it = argument as XPathNodeIterator;
            if (it != null)
            {
                return IteratorToString(it);
            }
            //return XmlConvert.ToXPathString(argument);
            return XmlTools.ConvertToString(argument);
        }

        public static bool ToBoolean(object argument)
        {
            XPathNodeIterator it = argument as XPathNodeIterator;
            if (it != null)
            {
                return Convert.ToBoolean(IteratorToString(it), CultureInfo.InvariantCulture);
            }
            XPathNavigator nav = argument as XPathNavigator;
            if (nav != null)
            {
                return Convert.ToBoolean(nav.ToString(), CultureInfo.InvariantCulture);
            }
            return Convert.ToBoolean(argument, CultureInfo.InvariantCulture);
        }

        public static double ToNumber(object argument)
        {
            XPathNodeIterator it = argument as XPathNodeIterator;
            if (it != null)
            {
                //return XmlConvert.ToXPathDouble(IteratorToString(it));
                return XmlConvert.ToDouble(IteratorToString(it));
            }
            XPathNavigator nav = argument as XPathNavigator;
            if (nav != null)
            {
                //return XmlConvert.ToXPathDouble(nav.ToString());
                return XmlConvert.ToDouble(nav.ToString());
            }
            //return XmlConvert.ToXPathDouble(argument);
            return XmlConvert.ToDouble(XmlTools.ConvertToString(argument));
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
