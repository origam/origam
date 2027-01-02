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

using System.Collections.Concurrent;
using LibGit2Sharp;
using Origam.DA.ObjectPersistence;

namespace Origam.Architect.Server.Services;

public class GitNodeStatusService
{
    private readonly string sourcePath;
    private readonly string repoPath;
    private readonly string workingDirectory;
    private readonly bool gitSupported;
    private readonly object cacheLock = new();
    private readonly ConcurrentDictionary<string, bool> dirtyCache = new();

    public GitNodeStatusService(OrigamSettings settings)
    {
        sourcePath = settings?.ModelSourceControlLocation;
        if (string.IsNullOrEmpty(sourcePath))
        {
            return;
        }
        repoPath = Repository.Discover(sourcePath);
        if (repoPath == null)
        {
            return;
        }
        using var repo = new Repository(repoPath);
        workingDirectory = repo.Info.WorkingDirectory;
        gitSupported = true;
    }

    public bool IsFileDirty(IPersistent item)
    {
        if (!gitSupported || item?.Files is not { Count: > 0 } files)
        {
            return false;
        }
        PrimeFileCache(files);
        return files.Any(file =>
            dirtyCache.TryGetValue(NormalizePath(file), out bool dirty) && dirty
        );
    }

    public void PrimeCache(IEnumerable<IPersistent> items)
    {
        if (gitSupported)
        {
            PrimeFileCache(items.SelectMany(item => item.Files ?? []));
        }
    }

    private void PrimeFileCache(IEnumerable<string> files)
    {
        lock (cacheLock)
        {
            var missingFiles = files
                .Select(NormalizePath)
                .Where(file => file != null && !dirtyCache.ContainsKey(file))
                .Distinct(StringComparer.Ordinal)
                .ToList();
            if (missingFiles.Count == 0)
            {
                return;
            }
            try
            {
                var paths = missingFiles.ToDictionary(
                    file => file,
                    GetGitPath,
                    StringComparer.Ordinal
                );
                string[] pathSpec = paths.Values.Where(path => path != null).Distinct().ToArray();
                var dirtyPaths = new HashSet<string>(
                    OperatingSystem.IsWindows()
                        ? StringComparer.OrdinalIgnoreCase
                        : StringComparer.Ordinal
                );
                if (pathSpec.Length > 0)
                {
                    using var repo = new Repository(repoPath);
                    // A single status walk avoids reopening and refreshing the Git index for every row.
                    RepositoryStatus status = repo.RetrieveStatus(
                        new StatusOptions
                        {
                            PathSpec = pathSpec,
                            DisablePathSpecMatch = true,
                            IncludeIgnored = true,
                            IncludeUntracked = true,
                            RecurseUntrackedDirs = true,
                            RecurseIgnoredDirs = true,
                            DetectRenamesInIndex = false,
                            DetectRenamesInWorkDir = false,
                        }
                    );
                    foreach (StatusEntry entry in status)
                    {
                        if (
                            entry.State != FileStatus.Unaltered
                            && entry.State != FileStatus.Nonexistent
                        )
                        {
                            dirtyPaths.Add(NormalizePath(entry.FilePath));
                        }
                    }
                }
                foreach (var (file, gitPath) in paths)
                {
                    dirtyCache[file] = gitPath != null && dirtyPaths.Contains(gitPath);
                }
            }
            catch (Exception exception)
                when (exception
                        is LibGit2SharpException
                            or IOException
                            or UnauthorizedAccessException
                            or ArgumentException
                            or InvalidOperationException
                )
            {
                // Leave failed checks uncached so the next request can retry.
            }
        }
    }

    private string GetGitPath(string file)
    {
        string relativeFile = Path.IsPathRooted(file)
            ? Path.GetRelativePath(sourcePath, file)
            : file;
        relativeFile = relativeFile.TrimStart(
            Path.DirectorySeparatorChar,
            Path.AltDirectorySeparatorChar
        );
        string absolutePath = Path.Combine(sourcePath, relativeFile);
        return File.Exists(absolutePath)
            ? NormalizePath(Path.GetRelativePath(workingDirectory, absolutePath))
            : null;
    }

    public void InvalidateCache(IEnumerable<string> files)
    {
        if (files == null)
        {
            return;
        }
        lock (cacheLock)
        {
            foreach (string file in files)
            {
                dirtyCache.TryRemove(NormalizePath(file), out _);
            }
        }
    }

    public void ClearCache()
    {
        lock (cacheLock)
        {
            dirtyCache.Clear();
        }
    }

    private static string NormalizePath(string path) => path?.Replace(oldChar: '\\', newChar: '/');
}
