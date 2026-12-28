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
using System.ComponentModel;
using Origam.DA.Common;
using Origam.DA.ObjectPersistence;
using Origam.Schema.ItemCollection;

namespace Origam.Schema.EntityModel;

/// <summary>
/// Summary description for EntityColumnReference.
/// </summary>
[SchemaItemDescription("Data Constant Reference", "Parameters", "icon_data-constant-reference.png")]
[HelpTopic("Data+Constant+Reference")]
[XmlModelRoot(CategoryConst)]
[DefaultProperty("DataConstant")]
[ClassMetaVersion("6.0.0")]
public class DataConstantReference : AbstractSchemaItem
{
    public const string CategoryConst = "DataConstantReference";

    public DataConstantReference()
        : base() { }

    public DataConstantReference(Guid schemaExtensionId)
        : base(schemaExtensionId) { }

    public DataConstantReference(Key primaryKey)
        : base(primaryKey) { }

    #region Overriden AbstractDataEntityColumn Members

    public override string ItemType
    {
        get { return CategoryConst; }
    }

    public override void GetParameterReferences(
        ISchemaItem parentItem,
        Dictionary<string, ParameterReference> list
    )
    {
        if (this.DataConstant != null)
        {
            base.GetParameterReferences(DataConstant, list);
        }
    }

    public override void GetExtraDependencies(List<ISchemaItem> dependencies)
    {
        dependencies.Add(this.DataConstant);
        base.GetExtraDependencies(dependencies);
    }

    public override ISchemaItemCollection ChildItems
    {
        get { return SchemaItemCollection.Create(); }
    }
    #endregion
    #region Properties
    public Guid DataConstantId;

    [Category("Reference")]
    [TypeConverter(typeof(DataConstantConverter))]
    [RefreshProperties(RefreshProperties.Repaint)]
    [NotNullModelElementRule()]
    [XmlReference("constant", "DataConstantId")]
    public DataConstant DataConstant
    {
        get
        {
            try
            {
                return (ISchemaItem)
                        this.PersistenceProvider.RetrieveInstance(
                            typeof(ISchemaItem),
                            new ModelElementKey(this.DataConstantId)
                        ) as DataConstant;
            }
            catch (Exception exception)
            {
                throw new Exception(
                    ResourceUtils.GetString("ErrorDataConstantNotFound", this.Name),
                    exception
                );
            }
        }
        set
        {
            DataConstantId = (Guid)value.PrimaryKey["Id"];
            if (Name == null || Name == "NewDataConstantReference")
            {
                Name = value.Name;
            }
        }
    }
    #endregion
}
