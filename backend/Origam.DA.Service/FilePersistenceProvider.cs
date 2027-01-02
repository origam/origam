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
using System.IO;
using System.Linq;
using System.Threading;
using System.Xml.Serialization;
using CSharpFunctionalExtensions;
using Origam.DA.ObjectPersistence;
using Origam.DA.Service.FileSystemModeCheckers;
using Origam.DA.Service.FileSystemModelCheckers;
using Origam.DA.Service.SchemaInfo;
using Origam.Extensions;
using Origam.Schema;
using Origam.Schema.EntityModel;

namespace Origam.DA.Service;

public interface IFilePersistenceProvider : IPersistenceProvider
{
    DirectoryInfo GetParentPackageDirectory(Guid itemId);
    bool Has(Guid id);
    DirectoryInfo TopDirectory { get; }
}

public class FilePersistenceProvider : AbstractPersistenceProvider, IFilePersistenceProvider
{
    private FilePersistenceIndex index;
    private readonly Persistor persistor;
    private readonly FileEventQueue fileEventQueue;
    private readonly FileFilter ignoredFileFilter;
    private readonly ILocalizationCache localizationCache;
    private readonly TrackerLoaderFactory trackerLoaderFactory;
    private readonly OrigamFileManager origamFileManager;
    private readonly IRuntimeModelConfig runtimeModelConfig;
    private readonly DateTime instanceCreationTime;
    public override bool InTransaction => persistor.IsInTransaction;
    public override ILocalizationCache LocalizationCache => localizationCache;
    public HashSet<Guid> LoadedPackages
    {
        set => index.LoadedPackages = value;
    }

    public DirectoryInfo TopDirectory { get; }

    public FilePersistenceProvider(
        DirectoryInfo topDirectory,
        FileEventQueue fileEventQueue,
        FileFilter ignoredFileFilter,
        TrackerLoaderFactory trackerLoaderFactory,
        OrigamFileFactory origamFileFactory,
        FilePersistenceIndex index,
        OrigamFileManager origamFileManager,
        bool checkRules,
        IRuntimeModelConfig runtimeModelConfig
    )
    {
        instanceCreationTime = DateTime.Now;
        CheckRules = checkRules;
        this.origamFileManager = origamFileManager;
        this.runtimeModelConfig = runtimeModelConfig;
        this.trackerLoaderFactory = trackerLoaderFactory;
        localizationCache = new LocalizationCache();
        TopDirectory = topDirectory;
        this.index = index;
        this.fileEventQueue = fileEventQueue;
        this.ignoredFileFilter = ignoredFileFilter;
        persistor = new Persistor(
            this,
            index,
            origamFileFactory,
            origamFileManager,
            trackerLoaderFactory
        );
        fileEventQueue.Start();
        InstancePersisted += (sender, persistent) =>
        {
            if (persistent is ISchemaItem item)
            {
                ReferenceIndexManager.UpdateNowOrDeffer(item);
            }
        };
        runtimeModelConfig.ConfigurationReloaded += OnRuntimeModelConfigReloaded;
    }

    private void OnRuntimeModelConfigReloaded(object sender, List<Guid> invalidatedItemIds)
    {
        foreach (Guid itemId in invalidatedItemIds)
        {
            FindPersistedObjectInfo(itemId)?.OrigamFile.RemoveFromCache(itemId);
        }
    }

    #region UNUSED
    public override ICompiledModel CompiledModel
    {
        get => throw new NotImplementedException();
        set => throw new NotImplementedException();
    }
    #endregion

    public override void RestrictToLoadedPackage(bool restrictToLoadedPackage)
    {
        index = restrictToLoadedPackage
            ? FilePersistenceIndex.GetPackageRespectingVersion(index)
            : FilePersistenceIndex.GetPackageIgnoringVersion(index);
    }

    public void PersistIndex()
    {
        PersistIndex(false);
    }

    public void PersistIndex(bool unloadProject)
    {
        index.AddToPersist(trackerLoaderFactory, unloadProject);
    }

    public override void BeginTransaction()
    {
        persistor.BeginTransaction();
    }

    public override void EndTransaction()
    {
        persistor.EndTransaction();
        base.EndTransaction();
    }

    public override void EndTransactionDontSave()
    {
        base.EndTransactionDontSave();
        persistor.EndTransactionDontSave();
        Maybe<XmlLoadError> result = ReloadFiles();
        if (result.HasValue)
        {
            throw new Exception(result.Value.Message);
        }
        PersistIndex(false);
    }

    public override bool IsInTransaction => persistor.IsInTransaction;
    public bool CheckRules { get; }

    private IFilePersistent RetrieveInstance(
        PersistedObjectInfo persistedObjInfo,
        bool useCache = true
    )
    {
        var id = persistedObjInfo.Id;
        var retrievedInstance = persistedObjInfo.OrigamFile.LoadObject(id, this, useCache);
        if (retrievedInstance == null)
        {
            // we know the instance was persisted (we found PersistedObjectInfo),
            // but we could not find it...
            throw new Exception("PersistedObjectInfo was found but no instance was returned.");
        }
        runtimeModelConfig.SetConfigurationValues(retrievedInstance);
        return retrievedInstance;
    }

    public override object RetrieveValue(Guid instanceId, Type parentType, string fieldName)
    {
        var objInfo = index.GetById(instanceId);
        return objInfo?.OrigamFile.GetFromExternalFile(instanceId, fieldName);
    }

    public new T RetrieveInstance<T>(Guid id)
    {
        return (T)RetrieveInstance(typeof(T), new Key { { "Id", id } });
    }

    public override object RetrieveInstance(Type type, Key primaryKey) =>
        RetrieveInstance(type, primaryKey, true);

    public override object RetrieveInstance(Type type, Key primaryKey, bool useCache) =>
        RetrieveInstance(
            type: type,
            primaryKey: primaryKey,
            useCache: useCache,
            throwNotFoundException: true
        );

    public override object RetrieveInstance(
        Type type,
        Key primaryKey,
        bool useCache,
        bool throwNotFoundException
    ) => RetrieveInstance(primaryKey, useCache, throwNotFoundException);

    private IFilePersistent RetrieveInstance(
        Key primaryKey,
        bool useCache,
        bool throwNotFoundException
    )
    {
        if ((Guid)primaryKey["Id"] == Guid.Empty)
        {
            return null;
        }
        var persistedObjectInfo = FindPersistedObjectInfo(primaryKey);
        if (persistedObjectInfo == null && throwNotFoundException)
        {
            throw new Exception(GetNotFoundMessage((Guid)primaryKey["Id"]));
        }
        return persistedObjectInfo == null ? null : RetrieveInstance(persistedObjectInfo, useCache);
    }

    private string GetNotFoundMessage(Guid id)
    {
        string packageName = index.FindPackageName(id);
        return packageName == null
            ? string.Format(Strings.InstanceNotFound, id)
            : string.Format(Strings.InstanceInPackageNotLoaded, id, packageName);
    }

    private PersistedObjectInfo FindPersistedObjectInfo(Key primaryKey)
    {
        var id = (Guid)primaryKey["Id"];
        return id.Equals(Guid.Empty) ? null : FindPersistedObjectInfo(id);
    }

    public PersistedObjectInfo FindPersistedObjectInfo(Guid id)
    {
        return persistor.GetObjInfoFromTransactionStore(id) ?? index.GetById(id);
    }

    public override List<string> Files(IPersistent persistentObject)
    {
        var result = new List<string>();
        var fileInfo = FindPersistedObjectInfo(persistentObject.Id);
        if (fileInfo == null)
        {
            // new not yet persisted instance
            return new List<string>();
        }
        result.Add(fileInfo.OrigamFile.Path.Relative);
        result.AddRange(fileInfo.OrigamFile.ExternalFiles.Select(x => x.FullName).ToList());
        return result;
    }

    public override void RefreshInstance(IPersistent persistentObject)
    {
        if (!(persistentObject is IFilePersistent origObject))
        {
            throw new InvalidOperationException(
                $"Object does not implement {nameof(IFilePersistent)}"
            );
        }
        if (!origObject.IsPersisted)
        {
            throw new InvalidOperationException(
                ResourceUtils.GetString("NoRefreshForNotPersisted")
            );
        }
        var upToDateObject = this.RetrieveInstance(
            primaryKey: origObject.PrimaryKey,
            useCache: true,
            throwNotFoundException: false
        )
            ?? throw new Exception(
                "Cannot refresh object that does not exist any more. Object id: "
                    + persistentObject.Id
            );
        Reflector.CopyMembers(
            source: upToDateObject,
            target: origObject,
            attributeTypes: new[]
            {
                typeof(XmlAttributeAttribute),
                typeof(XmlExternalFileReference),
                typeof(XmlParentAttribute),
                typeof(XmlReferenceAttribute),
            }
        );
    }

    public override void RemoveFromCache(IPersistent instance)
    {
        index.GetById(instance.Id)?.OrigamFile.RemoveFromCache(instance.Id);
    }

    public override List<T> RetrieveList<T>(IDictionary<string, object> filter = null)
    {
        if (filter != null && filter.Count > 0)
        {
            throw new NotImplementedException("Filtering not implemented.");
        }
        return typeof(T)
            .GetAllPublicSubTypes()
            .SelectMany(RetrieveAll)
            .Distinct()
            .Where(x => x != null)
            .OfType<T>()
            .ToList();
    }

    private IEnumerable<object> RetrieveAll(Type type)
    {
        var category = CategoryFactory.Create(type);
        if (string.IsNullOrWhiteSpace(category))
        {
            return new List<object>();
        }
        return index.GetListByCategory(category).Select(objInfo => RetrieveInstance(objInfo));
    }

    public override List<T> RetrieveListByParent<T>(
        Key primaryKey,
        string parentTableName,
        string childTableName,
        bool useCache
    )
    {
        return RetrieveListByParent(
                (Guid)primaryKey["Id"],
                CategoryFactory.Create(typeof(T)),
                typeof(T),
                useCache
            )
            .CastToList<T>();
    }

    private List<IFilePersistent> RetrieveListByParent(
        Guid id,
        string category,
        Type type,
        bool useCache
    )
    {
        var result = new List<IFilePersistent>();
        foreach (var objInfo in index.GetByParentId(id))
        {
            if (!string.IsNullOrWhiteSpace(category) && (objInfo.Category != category))
            {
                continue;
            }
            IFilePersistent instance = RetrieveInstance(objInfo, useCache);
            if (type == null || type.IsInstanceOfType(instance))
            {
                result.Add(instance);
            }
        }
        return result;
    }

    public override void Persist(IPersistent obj)
    {
        persistor.Persist(obj, CheckRules);
        runtimeModelConfig.UpdateConfig(obj);
        base.Persist(obj);
    }

    public override void FlushCache()
    {
        index.ClearCache();
    }

    public override void DeletePackage(Guid packageId)
    {
        var dependentPackages = string.Join(
            ", ",
            RetrieveList<PackageReference>()
                .Where(x => x.ReferencedPackage.Id == packageId)
                .Select(x => x.Package.Name)
        );
        if (dependentPackages != "")
        {
            throw new Exception(
                "Cannot delete this package because it is referenced by: " + dependentPackages
            );
        }
        var packageDir = index.FindPackageDirectory(packageId);
        origamFileManager.RemoveDirectoryWithContents(packageDir);
        Maybe<XmlLoadError> result = ReloadFiles();
        if (result.HasValue)
        {
            throw new Exception(result.Value.Message);
        }
    }

    public override object Clone()
    {
        throw new NotImplementedException();
    }

    public override void Dispose()
    {
        fileEventQueue.Stop();
        localizationCache.Dispose();
        index?.Dispose();
        origamFileManager.Dispose();
        runtimeModelConfig.ConfigurationReloaded -= OnRuntimeModelConfigReloaded;
        runtimeModelConfig.Dispose();
    }

    public override T[] FullTextSearch<T>(string text)
    {
        var lookingForAGuid = Guid.TryParse(text, out Guid guidToLookFor);
        return lookingForAGuid
            ? FindSingleItemById<T>(guidToLookFor)
            : FindStringInPersistedFiles<T>(text);
    }

    private T[] FindStringInPersistedFiles<T>(string text)
    {
        return new FlatFileSearcher(text)
            .SearchIn(index.GetLoadedPackageDirectories().Values)
            .Select(itemId => index.GetById(itemId))
            .Select(objInfo => RetrieveInstance(objInfo))
            .OfType<T>()
            .ToArray();
    }

    private T[] FindSingleItemById<T>(Guid guidToLookFor)
    {
        var objInfo = index.GetById(guidToLookFor);
        if (objInfo != null)
        {
            return new[] { (T)RetrieveInstance(objInfo) };
        }
        return new T[0];
    }

    public override List<T> RetrieveListByPackage<T>(Guid packageId)
    {
        return index
            .GetByPackage(packageId)
            .Select(objInfo => RetrieveInstance(objInfo))
            .Where(obj => obj is T)
            .Cast<T>()
            .ToList();
    }

    public override List<T> RetrieveListByCategory<T>(string category)
    {
        return index
            .GetListByCategory(category)
            .Select(objInfo => RetrieveInstance(objInfo))
            .Cast<T>()
            .ToList();
    }

    public bool HasUngroupedRootItems(string category)
    {
        return index
            .GetListByCategory(category)
            .Any(item =>
                item.ParentId == Guid.Empty && item.OrigamFile.ParentFolderIds.GroupId == Guid.Empty
            );
    }

    public bool HasRootGroupChildren(string category, Guid groupId)
    {
        return index
            .GetByParentFolder(OrigamFile.GroupCategory, groupId)
            .Any(item => item.Category == category || item.Category == OrigamFile.GroupCategory);
    }

    public List<ISchemaItem> RetrieveRootItemsInGroup(string category, Guid groupId)
    {
        return index
            .GetByParentFolder(OrigamFile.GroupCategory, groupId)
            .Where(item => item.Category == category)
            .Select(item => RetrieveInstance(item))
            .Cast<ISchemaItem>()
            .ToList();
    }

    public override List<T> RetrieveListByGroup<T>(Key primaryKey)
    {
        var category = CategoryFactory.Create(typeof(T));
        return index
            .GetByParentFolder(category, (Guid)primaryKey["Id"])
            // Folder membership includes ordinary model items as well as subgroups.
            // Filter group metadata before constructing unrelated root instances.
            .Where(item => typeof(T) != typeof(SchemaItemGroup) || item.Category == category)
            .Select(objInfo => RetrieveInstance(objInfo))
            .Where(x => x is T)
            .Cast<T>()
            .ToList();
    }

    public Maybe<XmlLoadError> ReloadFiles()
    {
        localizationCache.Reload();
        return index.ReloadFiles(trackerLoaderFactory);
    }

    public DirectoryInfo GetParentPackageDirectory(Guid itemId)
    {
        var item = (ISchemaItem)RetrieveInstance(
            type: null,
            primaryKey: new Key { { "Id", itemId } }
        );
        if (item == null)
        {
            throw new Exception("Item " + itemId + " not found in model");
        }
        var packageId = item.SchemaExtensionId;
        index.GetLoadedPackageDirectories().TryGetValue(packageId, out var directory);
        return directory
            ?? throw new Exception(
                "package: " + packageId + " not found among currently loaded packages"
            );
    }

    public bool Has(Guid id)
    {
        var retrievedInstance = RetrieveInstance(
            type: null,
            primaryKey: new Key { { "Id", id } },
            useCache: true,
            throwNotFoundException: false
        );
        return retrievedInstance != null;
    }

    public List<SchemaItemInfo> RetrieveSchemaItemInfos()
    {
        return RetrieveList<IDataEntity>()
            .OrderBy(entity => entity.Name)
            .Select(CreateSchemaItemInfo)
            .ToList();
    }

    private SchemaItemInfo CreateSchemaItemInfo(IDataEntity entity)
    {
        return new SchemaItemInfo(
            Id: entity.Id.ToString("D"),
            Name: entity.Name,
            Kind: KindOf(entity),
            Package: entity.Group?.Name,
            Fields: entity
                .EntityColumns.Where(column => column.Name != null)
                .OrderBy(column => column.Name)
                .Select(column => column.Name)
                .ToList(),
            PrimaryKey: ToRelatedItems(
                entity.EntityPrimaryKey.Where(column => column.Name != null)
            ),
            UsedBy: ToRelatedItems(RetrieveRootItemsUsingEntity(entity.Id))
        );
    }

    private static List<RelatedItem> ToRelatedItems(IEnumerable<ISchemaItem> items)
    {
        return items
            .Select(item => new RelatedItem(item.Id.ToString("D"), item.Name, KindOf(item)))
            .OrderBy(item => item.Kind)
            .ThenBy(item => item.Name)
            .ToList();
    }

    private static string KindOf(ISchemaItem item)
    {
        return item.ModelDescription() ?? item.GetType().Name;
    }

    private List<ISchemaItem> RetrieveRootItemsUsingEntity(Guid entityId)
    {
        List<ISchemaItem> directRoots = RetrieveNonEntityRootItemsReferencing(entityId);
        var rootsById = new Dictionary<Guid, ISchemaItem>();
        foreach (
            ISchemaItem root in directRoots.Concat(
                directRoots.SelectMany(directRoot =>
                    RetrieveNonEntityRootItemsReferencing(directRoot.Id)
                )
            )
        )
        {
            rootsById[root.Id] = root;
        }
        return rootsById.Values.ToList();
    }

    private List<ISchemaItem> RetrieveNonEntityRootItemsReferencing(Guid itemId)
    {
        return RetrieveReferencingRootItems(itemId).Where(root => root is not IDataEntity).ToList();
    }

    private List<ISchemaItem> RetrieveReferencingRootItems(Guid itemId)
    {
        if (!ReferenceIndexManager.Initialized)
        {
            throw new InvalidOperationException(Strings.ReferenceIndexNotReady);
        }
        var rootInfosById = new Dictionary<Guid, PersistedObjectInfo>();
        foreach (ReferenceInfo reference in ReferenceIndexManager.GetReferences(itemId).ToList())
        {
            PersistedObjectInfo rootInfo = FindRootObjectInfo(reference.Id);
            if (rootInfo != null && rootInfo.Id != itemId)
            {
                rootInfosById[rootInfo.Id] = rootInfo;
            }
        }
        return rootInfosById
            .Values.Select(rootInfo => RetrieveInstance(rootInfo))
            .OfType<ISchemaItem>()
            .ToList();
    }

    private PersistedObjectInfo FindRootObjectInfo(Guid id)
    {
        PersistedObjectInfo objectInfo = FindPersistedObjectInfo(id);
        while (objectInfo != null && objectInfo.ParentId != Guid.Empty)
        {
            objectInfo = FindPersistedObjectInfo(objectInfo.ParentId);
        }
        return objectInfo;
    }

    public List<ModelErrorSection> GetFileErrors(
        string[] ignoreDirectoryNames,
        CancellationToken cancellationToken
    )
    {
        List<FileInfo> modelDirectoryFiles = TopDirectory
            .GetAllFilesInSubDirectories()
            .Where(file => file.CreationTime < instanceCreationTime)
            .ToList();
        return new IFileSystemModelChecker[]
        {
            new ModelStructureChecker(TopDirectory),
            new FileNameChecker(this, index),
            new DuplicateIdChecker(this, modelDirectoryFiles),
            new ReferenceFileChecker(this, modelDirectoryFiles),
            new DirectoryChecker(ignoreDirectoryNames, this),
            new XmlReferencePropertyChecker(this),
            new DeadModelFilesChecker(
                filePersistenceProvider: this,
                ignoredFileFilter: ignoredFileFilter,
                modelDirectoryFiles: modelDirectoryFiles
            ),
        }
            .SelectMany(checker =>
            {
                cancellationToken.ThrowIfCancellationRequested();
                return RunChecker(checker);
            })
            .Where(errorSection => !errorSection.IsEmpty)
            .ToList();
    }

    // A failing checker is reported as its own section; others still run.
    private static List<ModelErrorSection> RunChecker(IFileSystemModelChecker checker)
    {
        string checkerName = checker.GetType().Name;
        try
        {
            // Force enumeration here to catch exceptions from lazy checkers.
            return checker.GetErrors().ToList();
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception exception)
        {
            var failureMessages = new List<ErrorMessage>
            {
                new ErrorMessage(text: exception.Message),
            };
            return new List<ModelErrorSection>
            {
                new ModelErrorSection(
                    caption: string.Format(Strings.ModelCheckerCouldNotFinish, checkerName),
                    errorMessages: failureMessages
                ),
            };
        }
    }
}
