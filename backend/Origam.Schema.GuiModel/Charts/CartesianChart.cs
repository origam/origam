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
using Origam.DA.Common;

namespace Origam.Schema.GuiModel;

[SchemaItemDescription("Cartesian Chart", "icon_cartesian-chart.png")]
[HelpTopic("Cartesian+Charts")]
[ClassMetaVersion("6.0.0")]
public class CartesianChart : AbstractChart
{
    public CartesianChart()
        : base()
    {
        Init();
    }

    public CartesianChart(Guid schemaExtensionId)
        : base(schemaExtensionId)
    {
        Init();
    }

    public CartesianChart(Key primaryKey)
        : base(primaryKey)
    {
        Init();
    }

    private void Init()
    {
        this.ChildItemTypes.Add(typeof(CartesianChartVerticalAxis));
        this.ChildItemTypes.Add(typeof(CartesianChartHorizontalAxis));
        this.ChildItemTypes.Add(typeof(ColumnSeries));
        this.ChildItemTypes.Add(typeof(LineSeries));
    }

    #region ISchemaItemFactory Members
    public override T NewItem<T>(Guid schemaExtensionId, SchemaItemGroup group)
    {
        string itemName = null;
        if (typeof(T) == typeof(ChartFormMapping))
        {
            itemName = "NewChartFormMapping";
        }
        else if (typeof(T) == typeof(CartesianChartVerticalAxis))
        {
            itemName = "NewCartesianChartVerticalAxis";
        }
        else if (typeof(T) == typeof(CartesianChartHorizontalAxis))
        {
            itemName = "NewCartesianChartHorizontalAxis";
        }
        else if (typeof(T) == typeof(ColumnSeries))
        {
            itemName = "NewColumnSeries";
        }
        else if (typeof(T) == typeof(LineSeries))
        {
            itemName = "NewLineSeries";
        }
        return base.NewItem<T>(schemaExtensionId, group, itemName);
    }
    #endregion
}
