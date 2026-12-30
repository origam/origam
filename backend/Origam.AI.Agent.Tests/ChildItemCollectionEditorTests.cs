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

using NUnit.Framework;
using Origam.Architect.Server.Services.CollectionEditor;
using Origam.Schema;
using Origam.Schema.GuiModel;
using Origam.Schema.MenuModel;

namespace Origam.AI.Agent.Tests;

[TestFixture]
public class ChildItemCollectionEditorTests
{
    private readonly ChildItemCollectionEditor editor = new(null!, null!, null!, null!);

    [Test]
    public void OwnMemberOfADeclaredCollectionIsOwned()
    {
        var action = new EntityMenuAction();
        var mapping = new EntityUIActionParameterMapping { ParentItem = action };

        Assert.That(GetOwnedItem(action, "ParameterMappings", mapping), Is.SameAs(mapping));
    }

    [Test]
    public void InheritedMemberIsNotOwned()
    {
        var action = new EntityMenuAction();
        var mapping = new EntityUIActionParameterMapping
        {
            ParentItem = action,
            DerivedFrom = new EntityMenuAction(),
        };

        Assert.That(GetOwnedItem(action, "ParameterMappings", mapping), Is.Null);
    }

    [Test]
    public void MemberOfAnotherItemIsNotOwned()
    {
        var mapping = new EntityUIActionParameterMapping { ParentItem = new EntityMenuAction() };

        Assert.That(GetOwnedItem(new EntityMenuAction(), "ParameterMappings", mapping), Is.Null);
    }

    [Test]
    public void MemberOfAnUndeclaredCollectionIsNotOwned()
    {
        var screen = new FormControlSet();
        var alternative = new ControlSetItem { ParentItem = screen, IsAlternative = true };

        Assert.That(GetOwnedItem(screen, "Alternatives", alternative), Is.Null);
    }

    private ISchemaItem? GetOwnedItem(ISchemaItem item, string propertyName, ISchemaItem member)
    {
        return editor.GetOwnedItem(item, item.GetType().GetProperty(propertyName)!, member);
    }
}
