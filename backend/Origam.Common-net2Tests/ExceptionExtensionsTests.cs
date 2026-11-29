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
using System.Reflection;
using NUnit.Framework;
using Origam.Extensions;

namespace Origam.Common_net2Tests;

[TestFixture]
public class ExceptionExtensionsTests
{
    private static readonly Exception cause = new("Package A is not loaded. Item 1 not found");

    [Test]
    public void MessageWithoutCauseIsKept()
    {
        Assert.That(cause.GetMessageWithCauses(), Is.EqualTo(cause.Message));
    }

    [Test]
    public void CauseFollowsTheMessage()
    {
        var exception = new InvalidOperationException("Column not found.", cause);

        Assert.That(
            exception.GetMessageWithCauses(),
            Is.EqualTo("Column not found: Package A is not loaded. Item 1 not found")
        );
    }

    [Test]
    public void InvocationWrapperIsSkipped()
    {
        var exception = new TargetInvocationException(new Exception("Column not found", cause));

        Assert.That(
            exception.GetMessageWithCauses(),
            Is.EqualTo("Column not found: Package A is not loaded. Item 1 not found")
        );
    }

    [Test]
    public void CauseAlreadyInTheMessageIsNotRepeated()
    {
        var exception = new Exception("Column not found. " + cause.Message, cause);

        Assert.That(exception.GetMessageWithCauses(), Is.EqualTo(exception.Message));
    }
}
