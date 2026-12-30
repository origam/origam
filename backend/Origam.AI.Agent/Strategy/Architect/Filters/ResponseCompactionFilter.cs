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
using System.Text.Json;
using Microsoft.Extensions.AI;
using Origam.AI.Agent.Extensions;
using Origam.AI.Agent.Invocation;
using Origam.AI.Agent.Strategy.Architect.ItemTypes;

namespace Origam.AI.Agent.Strategy.Architect.Filters;

public class ResponseCompactionFilter(NewItemTypeCatalogService catalogService)
    : IToolInvocationFilter
{
    private const int MaxValueLength = 120;
    private const int MaxPropertiesLength = 1500;
    private const int MinimumExistingItems = 3;
    private const double ConventionThreshold = 0.8;
    private const string CollectionPropertyType = "collection";

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public async ValueTask<object?> OnFunctionInvocationAsync(
        FunctionInvocationContext context,
        IToolInvocation next,
        CancellationToken cancellationToken
    )
    {
        object? result = await next.InvokeAsync(context, cancellationToken);
        if (result is not string content)
        {
            return result;
        }

        try
        {
            return Compact(content) ?? result;
        }
        catch (JsonException)
        {
            return result;
        }
    }

    private string? Compact(string content)
    {
        string trimmed = content.TrimStart();
        if (trimmed.Length == 0 || (trimmed[0] != '{' && trimmed[0] != '['))
        {
            return null;
        }

        using var document = JsonDocument.Parse(content);
        JsonElement root = document.RootElement;

        if (root.ValueKind == JsonValueKind.Object)
        {
            return CompactObject(root);
        }

        if (root.ValueKind != JsonValueKind.Array)
        {
            return null;
        }

        var compactedItems = new List<string>();
        foreach (JsonElement item in root.EnumerateArray())
        {
            string? compactedItem =
                item.ValueKind == JsonValueKind.Object ? CompactObject(item) : null;
            if (compactedItem is null)
            {
                return null;
            }

            compactedItems.Add(compactedItem);
        }

        return compactedItems.Count == 0
            ? null
            : "[" + string.Join(separator: ",", compactedItems) + "]";
    }

    private string? CompactObject(JsonElement root)
    {
        if (root.TryGetProperty(propertyName: "propertyUpdates", out JsonElement propertyUpdates))
        {
            return CompactPropertyUpdates(root, propertyUpdates);
        }

        if (root.TryGetProperty(propertyName: "node", out JsonElement node))
        {
            return CompactEditorTab(root, node);
        }

        if (root.TryGetProperty(propertyName: "data", out JsonElement data) && HasRootControl(data))
        {
            return CompactDesignerUpdate(root, data);
        }

        if (IsWidget(root))
        {
            return JsonSerializer.Serialize(CompactWidget(root), JsonOptions);
        }

        if (
            root.TryGetProperty(propertyName: "screenItem", out JsonElement screenItem)
            && IsWidget(screenItem)
        )
        {
            return JsonSerializer.Serialize(CompactWidget(screenItem), JsonOptions);
        }

        if (
            root.TryGetProperty(propertyName: "targets", out JsonElement targets)
            && targets.ValueKind == JsonValueKind.Array
            && root.TryGetProperty(propertyName: "isSourceInActivePackage", out _)
        )
        {
            return CompactMoveTargets(root, targets);
        }

        if (
            root.TryGetProperty(propertyName: "members", out JsonElement members)
            && members.ValueKind == JsonValueKind.Array
            && root.TryGetProperty(propertyName: "newMembers", out JsonElement newMembers)
        )
        {
            return CompactCollection(root, members, newMembers);
        }

        return null;
    }

    private static string? CompactCollection(
        JsonElement root,
        JsonElement members,
        JsonElement newMembers
    )
    {
        var compactedMembers = new List<Dictionary<string, object?>>();
        foreach (JsonElement member in members.EnumerateArray())
        {
            string? readOnlyReason = member.GetStringOrNull(propertyName: "readOnlyReason");
            if (
                !member.TryGetProperty(propertyName: "properties", out JsonElement properties)
                || !TryReadProperties(
                    properties,
                    hints: null,
                    out string values,
                    out List<string> errors,
                    includeReadOnly: readOnlyReason is not null
                )
            )
            {
                return null;
            }

            var compactedMember = new Dictionary<string, object?>(StringComparer.Ordinal)
            {
                ["id"] = member.GetStringOrNull(propertyName: "id"),
                ["name"] = member.GetStringOrNull(propertyName: "name"),
                ["props"] = values,
                ["errors"] = errors,
            };
            if (readOnlyReason is not null)
            {
                compactedMember["readOnlyReason"] = readOnlyReason;
            }

            compactedMembers.Add(compactedMember);
        }

        var summary = new Dictionary<string, object?>(StringComparer.Ordinal)
        {
            ["isDirty"] = root.GetBooleanOrNull(propertyName: "isDirty"),
            ["members"] = compactedMembers,
            ["newMembers"] = newMembers,
        };
        return JsonSerializer.Serialize(summary, JsonOptions);
    }

    private static string CompactMoveTargets(JsonElement root, JsonElement targets)
    {
        var compactedTargets = new List<Dictionary<string, object?>>();
        foreach (JsonElement target in targets.EnumerateArray())
        {
            var compactedTarget = new Dictionary<string, object?>(StringComparer.Ordinal)
            {
                ["id"] = target.GetStringOrNull(propertyName: "id"),
                ["nodeText"] = target.GetStringOrNull(propertyName: "nodeText"),
                ["path"] = target.GetStringOrNull(propertyName: "path"),
            };
            if (target.GetInt32OrNull(propertyName: "depth") == 0)
            {
                compactedTarget["packageName"] = string.Empty;
            }
            else
            {
                compactedTarget["packageName"] = target.GetStringOrNull(
                    propertyName: "packageName"
                );
                compactedTarget["isInActivePackage"] = target.GetBooleanOrNull(
                    propertyName: "isInActivePackage"
                );
            }

            compactedTarget["isCurrentLocation"] = target.GetBooleanOrNull(
                propertyName: "isCurrentLocation"
            );
            compactedTarget["canMove"] = target.GetBooleanOrNull(propertyName: "canMove");
            compactedTarget["canCopy"] = target.GetBooleanOrNull(propertyName: "canCopy");
            compactedTargets.Add(compactedTarget);
        }

        var summary = new Dictionary<string, object?>(StringComparer.Ordinal)
        {
            ["isSourceInActivePackage"] = root.GetBooleanOrNull(
                propertyName: "isSourceInActivePackage"
            ),
        };
        string? packageRefusal = root.GetStringOrNull(propertyName: "packageRefusal");
        if (packageRefusal != null)
        {
            summary["packageRefusal"] = packageRefusal;
        }
        summary["targets"] = compactedTargets;
        summary["packageId"] = root.GetStringOrNull(propertyName: "packageId");
        if (root.TryGetProperty(propertyName: "packages", out JsonElement packages))
        {
            summary["packages"] = packages;
        }
        return JsonSerializer.Serialize(summary, JsonOptions);
    }

    private string? CompactEditorTab(JsonElement root, JsonElement node)
    {
        string? itemTypeName = node.GetStringOrNull(propertyName: "itemTypeName");
        if (
            node.ValueKind != JsonValueKind.Object
            || !root.TryGetProperty(propertyName: "data", out JsonElement data)
        )
        {
            return null;
        }

        var summary = new Dictionary<string, object?>(StringComparer.Ordinal)
        {
            ["id"] = node.GetStringOrNull(propertyName: "origamId"),
            ["name"] = node.GetStringOrNull(propertyName: "nodeText"),
            ["type"] = itemTypeName,
            ["saved"] = root.GetBooleanOrNull(propertyName: "isPersisted"),
        };

        if (HasRootControl(data))
        {
            AppendDesignerData(summary, data);
        }
        else if (
            TryReadProperties(
                data,
                GetConventionHints(itemTypeName),
                out string values,
                out List<string> errors
            )
        )
        {
            summary["parent"] = root.GetStringOrNull(propertyName: "parentName");
            summary["parentId"] = root.GetStringOrNull(propertyName: "parentOrigamId");
            summary["primaryKeyFieldId"] = root.GetStringOrNull(propertyName: "primaryKeyFieldId");
            summary["props"] = values;
            summary["errors"] = errors;
        }
        else
        {
            return null;
        }

        if (root.GetBooleanOrNull(propertyName: "discarded") == true)
        {
            summary["discarded"] = true;
        }

        return JsonSerializer.Serialize(summary, JsonOptions);
    }

    private static bool HasRootControl(JsonElement data)
    {
        return data.ValueKind == JsonValueKind.Object
            && data.TryGetProperty(propertyName: "rootControl", out JsonElement rootControl)
            && rootControl.ValueKind == JsonValueKind.Object;
    }

    private static bool IsWidget(JsonElement element)
    {
        return element.TryGetProperty(propertyName: "properties", out JsonElement properties)
            && properties.ValueKind == JsonValueKind.Array
            && element.GetStringOrNull(propertyName: "type") is not null
            && element.GetStringOrNull(propertyName: "id") is not null;
    }

    private static string CompactDesignerUpdate(JsonElement root, JsonElement data)
    {
        var summary = new Dictionary<string, object?>(StringComparer.Ordinal)
        {
            ["isDirty"] = root.GetBooleanOrNull(propertyName: "isDirty"),
            ["name"] = data.GetStringOrNull(propertyName: "name"),
        };
        AppendDesignerData(summary, data);
        return JsonSerializer.Serialize(summary, JsonOptions);
    }

    private static void AppendDesignerData(Dictionary<string, object?> summary, JsonElement data)
    {
        summary["dataSourceId"] = data.GetStringOrNull(propertyName: "selectedDataSourceId");
        if (
            data.TryGetProperty(propertyName: "fields", out JsonElement fields)
            && fields.ValueKind == JsonValueKind.Array
        )
        {
            summary["fields"] = string.Join(
                separator: ", ",
                fields
                    .EnumerateArray()
                    .Select(field =>
                        field.GetStringOrNull(propertyName: "name")
                        + "("
                        + field.GetStringOrNull(propertyName: "type")
                        + ")"
                    )
            );
        }

        if (
            data.TryGetProperty(propertyName: "dataMembers", out JsonElement dataMembers)
            && dataMembers.ValueKind == JsonValueKind.Array
        )
        {
            summary["dataMembers"] = string.Join(
                separator: ", ",
                dataMembers.EnumerateArray().Select(dataMember => dataMember.GetString())
            );
        }

        summary["root"] = CompactWidget(data.GetProperty("rootControl"));
        AppendWarnings(summary, data);
    }

    private static void AppendWarnings(Dictionary<string, object?> summary, JsonElement element)
    {
        if (
            element.TryGetProperty(propertyName: "warnings", out JsonElement warnings)
            && warnings.ValueKind == JsonValueKind.Array
            && warnings.GetArrayLength() > 0
        )
        {
            summary["warnings"] = warnings
                .EnumerateArray()
                .Select(warning => warning.GetString())
                .ToList();
        }
    }

    private static Dictionary<string, object?> CompactWidget(JsonElement widget)
    {
        var summary = new Dictionary<string, object?>(StringComparer.Ordinal)
        {
            ["id"] = widget.GetStringOrNull(propertyName: "id"),
            ["type"] = widget.GetStringOrNull(propertyName: "type"),
            ["name"] = widget.GetStringOrNull(propertyName: "name"),
        };
        if (widget.GetStringOrNull(propertyName: "boundField") is string boundField)
        {
            summary["field"] = boundField;
        }

        if (
            widget.TryGetProperty(propertyName: "properties", out JsonElement properties)
            && TryReadProperties(
                properties,
                hints: null,
                out string values,
                out List<string> errors,
                skipEmpty: true
            )
        )
        {
            summary["props"] = values;
            if (errors.Count > 0)
            {
                summary["errors"] = errors;
            }
        }

        if (
            widget.TryGetProperty(propertyName: "children", out JsonElement children)
            && children.ValueKind == JsonValueKind.Array
            && children.GetArrayLength() > 0
        )
        {
            summary["children"] = children.EnumerateArray().Select(CompactWidget).ToList();
        }

        AppendWarnings(summary, widget);
        return summary;
    }

    private static string? CompactPropertyUpdates(JsonElement root, JsonElement propertyUpdates)
    {
        if (
            !TryReadProperties(
                propertyUpdates,
                hints: null,
                out string values,
                out List<string> errors
            )
        )
        {
            return null;
        }

        var summary = new Dictionary<string, object?>(StringComparer.Ordinal)
        {
            ["isDirty"] = root.GetBooleanOrNull(propertyName: "isDirty"),
            ["props"] = values,
            ["errors"] = errors,
        };

        return JsonSerializer.Serialize(summary, JsonOptions);
    }

    private IReadOnlyDictionary<string, string>? GetConventionHints(string? itemTypeName)
    {
        ItemType? type = catalogService.CachedCatalog?.Types.FirstOrDefault(candidate =>
            string.Equals(candidate.Caption, itemTypeName, StringComparison.OrdinalIgnoreCase)
        );
        if (type is null || type.ExistingCount < MinimumExistingItems)
        {
            return null;
        }

        var hints = type
            .Properties.Where(property =>
                property.Type == "reference"
                && property.SetOnExisting >= type.ExistingCount * ConventionThreshold
            )
            .ToDictionary(
                property => property.Name,
                property => $", set on {property.SetOnExisting} of {type.ExistingCount} existing",
                StringComparer.OrdinalIgnoreCase
            );

        return hints.Count == 0 ? null : hints;
    }

    private static bool TryReadProperties(
        JsonElement properties,
        IReadOnlyDictionary<string, string>? hints,
        out string values,
        out List<string> errors,
        bool skipEmpty = false,
        bool includeReadOnly = false
    )
    {
        values = string.Empty;
        errors = new List<string>();

        if (properties.ValueKind != JsonValueKind.Array)
        {
            return false;
        }

        var builder = new StringBuilder();
        bool truncated = false;

        foreach (JsonElement property in properties.EnumerateArray())
        {
            if (property.ValueKind != JsonValueKind.Object)
            {
                return false;
            }

            string? name = property.GetStringOrNull(propertyName: "name")
                ?? property.GetStringOrNull(propertyName: "propertyName");
            if (name is null)
            {
                return false;
            }

            AppendErrors(errors, name, property);

            bool isCollection =
                property.GetStringOrNull(propertyName: "type") == CollectionPropertyType;
            if (
                truncated
                || (
                    property.GetBooleanOrNull(propertyName: "readOnly") == true
                    && !isCollection
                    && !includeReadOnly
                )
            )
            {
                continue;
            }

            string value = DescribeValue(property);
            if (skipEmpty && (value.Length == 0 || value == "null"))
            {
                continue;
            }

            if (builder.Length >= MaxPropertiesLength)
            {
                builder.Append("; ...");
                truncated = true;
                continue;
            }

            if (builder.Length > 0)
            {
                builder.Append("; ");
            }

            builder
                .Append(name)
                .Append(DescribeKind(property, name, value, hints))
                .Append('=')
                .Append(value);
        }

        values = builder.ToString();
        return true;
    }

    private static void AppendErrors(List<string> errors, string name, JsonElement property)
    {
        if (
            !property.TryGetProperty(propertyName: "errors", out JsonElement propertyErrors)
            || propertyErrors.ValueKind != JsonValueKind.Array
        )
        {
            return;
        }

        foreach (JsonElement error in propertyErrors.EnumerateArray())
        {
            if (error.ValueKind == JsonValueKind.String)
            {
                errors.Add($"{name}: {error.GetString()}");
            }
        }
    }

    private static string DescribeValue(JsonElement property)
    {
        if (!property.TryGetProperty(propertyName: "value", out JsonElement value))
        {
            return "null";
        }

        string text = value.ValueKind switch
        {
            JsonValueKind.Null or JsonValueKind.Undefined => "null",
            JsonValueKind.String => value.GetString() ?? string.Empty,
            JsonValueKind.Array => string.Join(
                separator: ", ",
                value
                    .EnumerateArray()
                    .Select(member => member.GetStringOrNullIgnoreCase(propertyName: "name"))
            ),
            _ => value.GetRawText(),
        };

        text = text.ReplaceLineEndings(replacementText: " ");
        return text.Length <= MaxValueLength
            ? text
            : text.Substring(startIndex: 0, length: MaxValueLength) + "...";
    }

    private static string DescribeKind(
        JsonElement property,
        string name,
        string value,
        IReadOnlyDictionary<string, string>? hints
    )
    {
        string kind = property.GetStringOrNull(propertyName: "type") switch
        {
            "looukup" => "reference",
            "enum" => "enum",
            CollectionPropertyType => CollectionPropertyType,
            _ => string.Empty,
        };

        bool isEmpty = value.Length == 0 || value == "null";
        string hint =
            kind == "reference"
            && isEmpty
            && hints is not null
            && hints.TryGetValue(name, out string? found)
                ? found
                : string.Empty;

        return kind.Length == 0 ? string.Empty : $"({kind}{hint})";
    }
}
