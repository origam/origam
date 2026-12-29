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
using Origam.Schema.LookupModel;
using Origam.Schema.RuleModel;
using Origam.Workbench.Services;

namespace Origam.AI.Agent.Tests;

[TestFixture]
public class PropertyEditorFactoryTests
{
    private readonly EditorPropertyFactory factory = new(null!, null!);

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
            Assert.That(
                property.DropDownValues.Select(option => option.Name),
                Is.EqualTo(new[] { "Existing" })
            );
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
            Assert.That(property.DropDownValues, Has.Length.EqualTo(1));
            Assert.That(property.DropDownValues[0].Name, Is.EqualTo(nameof(TestMode.Second)));
            Assert.That(property.DropDownValues[0].Value, Is.EqualTo(1));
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
            Assert.That(property.DropDownValues, Has.Length.EqualTo(1));
            Assert.That(property.DropDownValues[0].Name, Is.EqualTo("SelectedRule"));
            Assert.That(property.DropDownValues[0].Value, Is.EqualTo(sample.Rule.Id));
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
            Assert.That(property.DropDownValues, Is.Empty);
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
            Assert.That(property.DropDownValues, Has.Length.EqualTo(1));
            Assert.That(factory.GetAvailableValues(propertyInfo, constant), Has.Length.EqualTo(2));
        });
    }

    [TestCase(OrigamDataType.String, "stored-key")]
    [TestCase(OrigamDataType.UniqueIdentifier, "3574ca3b-fdb2-4c31-a9cd-61e9c2a15c73")]
    public void LookupConstantResolvesOnlyItsSelectedLabel(OrigamDataType dataType, string value)
    {
        var lookup = new DataServiceDataLookup();
        var persistence = DispatchProxy.Create<IPersistenceProvider, EmptyPersistenceProvider>();
        ((EmptyPersistenceProvider)persistence).Item = lookup;
        var lookupService = DispatchProxy.Create<IDataLookupService, SingleValueLookupService>();
        var probe = (SingleValueLookupService)lookupService;
        var constant = new DataConstant
        {
            DataType = dataType,
            XmlValue = value,
            DataLookupId = lookup.Id,
            PersistenceProvider = persistence,
        };
        var property = new EditorPropertyFactory(null!, lookupService).Create(
            typeof(DataConstant).GetProperty(nameof(DataConstant.Value))!,
            constant
        );

        Assert.Multiple(() =>
        {
            Assert.That(property.Errors, Is.Null);
            Assert.That(property.Type, Is.EqualTo("looukup"));
            Assert.That(property.Value, Is.EqualTo("Selected label"));
            Assert.That(property.DropDownValues, Has.Length.EqualTo(1));
            Assert.That(property.DropDownValues[0].Name, Is.EqualTo("Selected label"));
            Assert.That(property.DropDownValues[0].Value, Is.EqualTo("Selected label"));
            Assert.That(probe.Calls, Is.EqualTo(1));
            Assert.That(
                probe.Arguments,
                Is.EqualTo(new object?[] { lookup.Id, constant.Value, false, false, null })
            );
        });
    }

    public class SingleValueLookupService : DispatchProxy
    {
        public int Calls { get; private set; }
        public object?[]? Arguments { get; private set; }

        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
        {
            if (targetMethod?.Name != nameof(IDataLookupService.GetDisplayText))
            {
                throw new NotSupportedException("Only the selected value may be loaded.");
            }
            Calls++;
            Arguments = args;
            return "Selected label";
        }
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
            Assert.That(property.DropDownValues, Is.Empty);
            Assert.That(property.Errors, Is.Null);
        });
    }

    public class EmptyPersistenceProvider : DispatchProxy
    {
        public ISchemaItem? Item { get; set; }

        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
        {
            if (targetMethod?.Name == nameof(IPersistenceProvider.RetrieveInstance))
            {
                return Item;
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
