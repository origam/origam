#region license

/*
Copyright 2005 - 2027 Advantage Solutions, s. r. o.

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

using System.Reflection;
using LibGit2Sharp;
using NUnit.Framework;
using Origam.Architect.Server.Services;
using Origam.DA.ObjectPersistence;

namespace Origam.AI.Agent.Tests;

[TestFixture]
public class GitNodeStatusServiceTests
{
    private string directory = null!;
    private string modelDirectory = null!;
    private GitNodeStatusService service = null!;

    [SetUp]
    public void SetUp()
    {
        directory = Path.Combine(Path.GetTempPath(), "origam-tree-git-" + Guid.NewGuid());
        modelDirectory = Path.Combine(directory, path2: "model");
        Directory.CreateDirectory(modelDirectory);
        Repository.Init(directory);
        foreach (
            string file in new[]
            {
                "clean.origam",
                "modified.origam",
                "staged.origam",
                "literal[1].origam",
                "multi.origam",
            }
        )
        {
            File.WriteAllText(Path.Combine(modelDirectory, file), contents: "baseline");
        }
        File.WriteAllText(
            Path.Combine(directory, path2: ".gitignore"),
            contents: "ignored.origam\n"
        );
        using var repo = new Repository(directory);
        Commands.Stage(repo, path: "*");
        var author = new Signature(
            name: "Tree tests",
            email: "tree-tests@example.invalid",
            when: DateTimeOffset.UtcNow
        );
        repo.Commit(message: "Initial files", author: author, committer: author);
        foreach (
            string file in new[]
            {
                "modified.origam",
                "staged.origam",
                "literal[1].origam",
                "untracked.origam",
                "ignored.origam",
            }
        )
        {
            File.WriteAllText(Path.Combine(modelDirectory, file), contents: "changed");
        }
        Commands.Stage(repo, path: "model/staged.origam");
        service = new GitNodeStatusService(
            new OrigamSettings { ModelSourceControlLocation = modelDirectory }
        );
    }

    [TearDown]
    public void TearDown()
    {
        Directory.Delete(directory, recursive: true);
    }

    [Test]
    public void BatchStatusMatchesIndividualGitChecksIncludingLiteralPaths()
    {
        string[] names =
        [
            "clean.origam",
            "modified.origam",
            "staged.origam",
            "literal[1].origam",
            "untracked.origam",
            "ignored.origam",
            "missing.origam",
        ];
        var items = names.Select(name => Item(name)).ToList();
        service.PrimeCache(items);
        using var repo = new Repository(directory);
        for (int index = 0; index < names.Length; index++)
        {
            FileStatus status = repo.RetrieveStatus("model/" + names[index]);
            bool expected = status != FileStatus.Unaltered && status != FileStatus.Nonexistent;
            Assert.That(service.IsFileDirty(items[index]), Is.EqualTo(expected), names[index]);
        }
    }

    [Test]
    public void ChecksEveryFileWithoutLeakingDirtyStateIntoOtherItems()
    {
        IPersistent multi = Item("multi.origam", "modified.origam");
        IPersistent clean = Item("multi.origam");
        IPersistent missingAndStaged = Item("missing.origam", "staged.origam");
        service.PrimeCache([multi, clean, missingAndStaged]);
        Assert.Multiple(() =>
        {
            Assert.That(service.IsFileDirty(multi), Is.True);
            Assert.That(service.IsFileDirty(clean), Is.False);
            Assert.That(service.IsFileDirty(missingAndStaged), Is.True);
        });
    }

    [Test]
    public void InvalidatingAFileRefreshesBothDirtyAndCleanStatus()
    {
        IPersistent item = Item("clean.origam");
        Assert.That(service.IsFileDirty(item), Is.False);
        File.WriteAllText(Path.Combine(modelDirectory, path2: "clean.origam"), contents: "changed");
        service.InvalidateCache(["clean.origam"]);
        Assert.That(service.IsFileDirty(item), Is.True);
        File.WriteAllText(
            Path.Combine(modelDirectory, path2: "clean.origam"),
            contents: "baseline"
        );
        service.InvalidateCache(["clean.origam"]);
        Assert.That(service.IsFileDirty(item), Is.False);
    }

    [Test]
    public void SupportsAbsolutePathsAndClearingTheCache()
    {
        IPersistent item = Item(Path.Combine(modelDirectory, path2: "clean.origam"));
        Assert.That(service.IsFileDirty(item), Is.False);
        File.WriteAllText(Path.Combine(modelDirectory, path2: "clean.origam"), contents: "changed");
        service.ClearCache();
        Assert.That(service.IsFileDirty(item), Is.True);
    }

    [Test]
    public void WorksWithoutAGitRepository()
    {
        var unversioned = new GitNodeStatusService(new OrigamSettings());
        unversioned.PrimeCache([Item("modified.origam")]);
        Assert.That(unversioned.IsFileDirty(Item("modified.origam")), Is.False);
    }

    private static IPersistent Item(params string[] files)
    {
        IPersistent item = DispatchProxy.Create<IPersistent, PersistentFilesProxy>();
        ((PersistentFilesProxy)item).ItemFiles = files.ToList();
        return item;
    }

    public class PersistentFilesProxy : DispatchProxy
    {
        public List<string> ItemFiles { get; set; } = [];

        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
        {
            if (targetMethod?.Name == "get_Files")
            {
                return ItemFiles;
            }
            throw new NotSupportedException();
        }
    }
}
