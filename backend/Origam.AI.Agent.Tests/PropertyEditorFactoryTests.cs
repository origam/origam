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

using System.ComponentModel;
using System.Reflection;
using NUnit.Framework;
using Origam.Architect.Server.Services;
using Origam.DA.ObjectPersistence;
using Origam.Schema;
using Origam.Schema.EntityModel;
using Origam.Schema.RuleModel;
using Origam.Workbench.Services;

namespace Origam.AI.Agent.Tests;

[TestFixture]
public class PropertyEditorFactoryTests
{
    private readonly EditorPropertyFactory factory = new(
        null!,
        DispatchProxy.Create<IDataLookupService, LookupLabels>()
    );

    [TestCase(nameof(Sample.Choice))]
    [TestCase(nameof(Sample.ConvertedChoice))]
    public void CreatingEditorMetadataDoesNotEnumerateOptions(string propertyName)
    {
        var sample = new Sample { FailLoading = true };
        var property = factory.Create(typeof(Sample).GetProperty(propertyName)!, sample);

        Assert.Multiple(() =>
        {
            Assert.That(property.Type, Is.EqualTo("looukup"));
            Assert.That(property.Errors, Is.Null);
            Assert.That(property.SelectedOption!.Name, Is.EqualTo("Existing"));
            Assert.That(sample.LoadCount, Is.Zero);
        });
    }

    [Test]
    public void EveryOptionRequestReadsTheCurrentValues()
    {
        var sample = new Sample();
        var property = typeof(Sample).GetProperty(nameof(Sample.Choice))!;
        var first = factory.GetAvailableValues(property, sample);
        sample.Options.Add("New");
        var second = factory.GetAvailableValues(property, sample);

        Assert.Multiple(() =>
        {
            Assert.That(first.Select(option => option.Name), Is.EqualTo(new[] { "Existing" }));
            Assert.That(
                second.Select(option => option.Name),
                Is.EqualTo(new[] { "Existing", "New" })
            );
            Assert.That(sample.LoadCount, Is.EqualTo(2));
        });
    }

    [Test]
    public void EnumMetadataContainsOnlyTheSelectionUntilOptionsAreRequested()
    {
        var propertyInfo = typeof(Sample).GetProperty(nameof(Sample.Mode))!;
        var property = factory.Create(propertyInfo, new Sample());

        Assert.Multiple(() =>
        {
            Assert.That(property.SelectedOption, Is.Not.Null);
            Assert.That(property.SelectedOption!.Name, Is.EqualTo(nameof(TestMode.Second)));
            Assert.That(property.SelectedOption!.Value, Is.EqualTo(1));
            Assert.That(
                factory.GetAvailableValues(propertyInfo, new Sample()),
                Has.Length.EqualTo(2)
            );
        });
    }

    [Test]
    public void ReferenceMetadataKeepsTheSelectedLabelWithoutLoadingTheList()
    {
        var sample = new ReferenceSample { Rule = new XslRule { Name = "SelectedRule" } };
        var property = factory.Create(
            typeof(ReferenceSample).GetProperty(nameof(ReferenceSample.Rule))!,
            sample
        );

        Assert.Multiple(() =>
        {
            Assert.That(property.SelectedOption, Is.Not.Null);
            Assert.That(property.SelectedOption!.Name, Is.EqualTo("SelectedRule"));
            Assert.That(property.SelectedOption!.Value, Is.EqualTo(sample.Rule.Id));
        });
    }

    [TestCase(OrigamDataType.String, "MAIL")]
    [TestCase(OrigamDataType.Float, "1.50")]
    [TestCase(OrigamDataType.Integer, "12")]
    public void ConstantWithoutLookupKeepsItsTextEditor(OrigamDataType dataType, string value)
    {
        var constant = new DataConstant
        {
            DataType = dataType,
            XmlValue = value,
            PersistenceProvider = DispatchProxy.Create<
                IPersistenceProvider,
                EmptyPersistenceProvider
            >(),
        };
        var property = factory.Create(
            typeof(DataConstant).GetProperty(nameof(DataConstant.Value))!,
            constant
        );

        Assert.Multiple(() =>
        {
            Assert.That(property.Type, Is.EqualTo("untyped"));
            Assert.That(property.Value, Is.EqualTo(value));
            Assert.That(property.SelectedOption, Is.Null);
            Assert.That(property.Errors, Is.Null);
        });
    }

    [Test]
    public void BooleanConstantOffersItsOptionsOnDemand()
    {
        var constant = new DataConstant
        {
            DataType = OrigamDataType.Boolean,
            Value = true,
            PersistenceProvider = DispatchProxy.Create<
                IPersistenceProvider,
                EmptyPersistenceProvider
            >(),
        };
        var propertyInfo = typeof(DataConstant).GetProperty(nameof(DataConstant.Value))!;
        var property = factory.Create(propertyInfo, constant);

        Assert.Multiple(() =>
        {
            Assert.That(property.Type, Is.EqualTo("looukup"));
            Assert.That(property.SelectedOption, Is.Not.Null);
            Assert.That(factory.GetAvailableValues(propertyInfo, constant), Has.Length.EqualTo(2));
        });
    }

    [Test]
    public void SortFieldWithoutEntityKeepsItsTextEditor()
    {
        var property = factory.Create(
            typeof(DataStructureSortSetItem).GetProperty(
                nameof(DataStructureSortSetItem.FieldName)
            )!,
            new DataStructureSortSetItem
            {
                PersistenceProvider = DispatchProxy.Create<
                    IPersistenceProvider,
                    EmptyPersistenceProvider
                >(),
            }
        );

        Assert.Multiple(() =>
        {
            Assert.That(property.Type, Is.EqualTo("string"));
            Assert.That(property.SelectedOption, Is.Null);
            Assert.That(property.Errors, Is.Null);
        });
    }

    [TestCase(OrigamDataType.UniqueIdentifier, "ac3c6975-a551-446a-978c-2cbe969a06e1")]
    [TestCase(OrigamDataType.String, "StoredValue")]
    public void ConstantLookupMetadataDoesNotEnumerateTheLookup(OrigamDataType type, string text)
    {
        var constant = new DataConstant
        {
            DataType = type,
            DataLookupId = Guid.NewGuid(),
            XmlValue = text,
            PersistenceProvider = DispatchProxy.Create<
                IPersistenceProvider,
                RejectPersistenceProvider
            >(),
        };
        var property = factory.Create(
            typeof(DataConstant).GetProperty(nameof(DataConstant.Value))!,
            constant
        );
        Assert.Multiple(() =>
        {
            Assert.That(property.Errors, Is.Null);
            Assert.That(property.Type, Is.EqualTo("looukup"));
            Assert.That(property.Value, Is.EqualTo(text));
            Assert.That(property.SelectedOption!.Name, Is.EqualTo(text));
            Assert.That(property.AllowCustomValue, Is.True);
        });
    }

    [Test]
    public void EmptyConstantLookupCanStillBeEditedAsInvariantText()
    {
        var constant = new DataConstant
        {
            DataType = OrigamDataType.Float,
            DataLookupId = Guid.NewGuid(),
            XmlValue = "1.50",
            PersistenceProvider = DispatchProxy.Create<
                IPersistenceProvider,
                EmptyPersistenceProvider
            >(),
        };
        var propertyInfo = typeof(DataConstant).GetProperty(nameof(DataConstant.Value))!;
        var metadata = factory.Create(propertyInfo, constant);
        var parsed = new Origam.Architect.Server.ArchitectLogic.PropertyParser(null!).Parse(
            propertyInfo,
            value: "2.25",
            instance: constant
        );
        Origam.Architect.Server.Utils.PropertyUtils.SetValue(propertyInfo, constant, parsed);
        Assert.Multiple(() =>
        {
            Assert.That(factory.GetAvailableValues(propertyInfo, constant), Is.Empty);
            Assert.That(metadata.AllowCustomValue, Is.True);
            Assert.That(constant.XmlValue, Is.EqualTo("2.25"));
        });
    }

    [Test]
    public void UnavailableConstantLookupDoesNotPreventEditingTheStoredValue()
    {
        var constant = new DataConstant
        {
            DataType = OrigamDataType.String,
            DataLookupId = Guid.NewGuid(),
            XmlValue = "Old",
            PersistenceProvider = DispatchProxy.Create<
                IPersistenceProvider,
                RejectPersistenceProvider
            >(),
        };
        var propertyInfo = typeof(DataConstant).GetProperty(nameof(DataConstant.Value))!;
        var metadata = factory.Create(propertyInfo, constant);
        var parsed = new Origam.Architect.Server.ArchitectLogic.PropertyParser(null!).Parse(
            propertyInfo,
            value: "New",
            instance: constant
        );
        Origam.Architect.Server.Utils.PropertyUtils.SetValue(propertyInfo, constant, parsed);
        Assert.Multiple(() =>
        {
            Assert.That(metadata.Errors, Is.Null);
            Assert.That(metadata.AllowCustomValue, Is.True);
            Assert.That(constant.XmlValue, Is.EqualTo("New"));
        });
    }

    [TestCase(OrigamDataType.UniqueIdentifier, "ac3c6975-a551-446a-978c-2cbe969a06e1")]
    [TestCase(OrigamDataType.String, "StoredValue")]
    public void ConstantMetadataGetsOnlyTheSelectedLookupLabel(OrigamDataType type, string text)
    {
        var lookup = DispatchProxy.Create<IDataLookupService, LookupLabels>();
        var labels = (LookupLabels)(object)lookup;
        labels.Label = "Friendly label";
        var constant = new DataConstant
        {
            DataType = type,
            DataLookupId = Guid.NewGuid(),
            XmlValue = text,
            PersistenceProvider = DispatchProxy.Create<
                IPersistenceProvider,
                RejectPersistenceProvider
            >(),
        };
        var property = new EditorPropertyFactory(null!, lookup).Create(
            typeof(DataConstant).GetProperty(nameof(DataConstant.Value))!,
            constant
        );
        Assert.Multiple(() =>
        {
            Assert.That(property.Errors, Is.Null);
            Assert.That(property.SelectedOption!.Name, Is.EqualTo("Friendly label"));
            Assert.That(property.SelectedOption.Value, Is.EqualTo(text));
            Assert.That(property.Value, Is.EqualTo(text));
            Assert.That(labels.Requests, Is.EqualTo(1));
            Assert.That(labels.LookupId, Is.EqualTo(constant.DataLookupId));
            Assert.That(labels.Value, Is.EqualTo(constant.Value));
            Assert.That(labels.UsedCache, Is.False);
        });
    }

    [Test]
    public void UnavailableSelectedLabelFallsBackToTheEditableStoredValue()
    {
        var lookup = DispatchProxy.Create<IDataLookupService, LookupLabels>();
        ((LookupLabels)(object)lookup).Fail = true;
        var constant = new DataConstant
        {
            DataType = OrigamDataType.String,
            DataLookupId = Guid.NewGuid(),
            Value = "Stored",
        };
        var property = new EditorPropertyFactory(null!, lookup).Create(
            typeof(DataConstant).GetProperty(nameof(DataConstant.Value))!,
            constant
        );
        Assert.Multiple(() =>
        {
            Assert.That(property.Errors, Is.Null);
            Assert.That(property.SelectedOption!.Name, Is.EqualTo("Stored"));
            Assert.That(property.AllowCustomValue, Is.True);
        });
    }

    public class LookupLabels : DispatchProxy
    {
        public string? Label { get; set; }
        public bool Fail { get; set; }
        public int Requests { get; private set; }
        public Guid LookupId { get; private set; }
        public object? Value { get; private set; }
        public bool UsedCache { get; private set; }

        protected override object? Invoke(MethodInfo? method, object?[]? args)
        {
            if (method?.Name != nameof(IDataLookupService.GetDisplayText) || args?.Length != 5)
            {
                throw new InvalidOperationException(
                    "Lookup lists must not be loaded with metadata."
                );
            }
            Requests++;
            LookupId = (Guid)args[0]!;
            Value = args[1];
            UsedCache = (bool)args[2]!;
            if (Fail)
            {
                throw new InvalidOperationException("Lookup unavailable.");
            }
            return Label;
        }
    }

    public class RejectPersistenceProvider : DispatchProxy
    {
        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args) =>
            throw new InvalidOperationException("Metadata must not resolve the lookup.");
    }

    public class EmptyPersistenceProvider : DispatchProxy
    {
        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
        {
            if (targetMethod?.Name == nameof(IPersistenceProvider.RetrieveInstance))
            {
                return null;
            }
            throw new NotSupportedException(targetMethod?.Name);
        }
    }

    public class Sample
    {
        public List<string> Options { get; } = ["Existing"];
        public int LoadCount { get; set; }
        public bool FailLoading { get; set; }

        [TypeConverter(typeof(OptionsConverter))]
        public string Choice { get; set; } = "Existing";

        [TypeConverter(typeof(OptionsConverter))]
        public object ConvertedChoice { get; set; } = "Existing";

        public TestMode Mode { get; set; } = TestMode.Second;
    }

    public class ReferenceSample
    {
        public ISchemaItem Rule { get; set; } = null!;
    }

    public enum TestMode
    {
        First,
        Second,
    }

    public class OptionsConverter : TypeConverter
    {
        public override bool GetStandardValuesSupported(ITypeDescriptorContext? context) => true;

        public override StandardValuesCollection GetStandardValues(ITypeDescriptorContext? context)
        {
            var sample = (Sample)context!.Instance!;
            sample.LoadCount++;
            if (sample.FailLoading)
            {
                throw new InvalidOperationException(
                    "Options must not be loaded with editor metadata."
                );
            }
            return new StandardValuesCollection(sample.Options.ToArray());
        }
    }
}
