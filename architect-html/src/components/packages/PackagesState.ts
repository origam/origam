/*
Copyright 2005 - 2025 Advantage Solutions, s. r. o. 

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

import { action, computed, observable } from 'mobx';
import { T } from '@/main';
import { askYesNoQuestion, YesNoResult } from '@dialogs/DialogUtils';
import { IDialogStackState } from '@dialogs/types';
import { IArchitectApi, IPackage, IPackagesInfo, IPackageVersionInfo } from '@api/IArchitectApi';
import { EditorTabViewState } from '@components/editorTabView/EditorTabViewState';
import { ModelTreeState } from '@components/modelTree/ModelTreeState';
import { TabViewState } from '@components/tabView/TabViewState';
import { ProgressBarState } from '@components/topBar/ProgressBarState';
import { UIState } from '@stores/UiState';

export class PackagesState {
  @observable.shallow accessor packages: IPackage[] = [];
  @observable accessor activePackageId: string | undefined;
  @observable accessor selectedPackageId: string | undefined;
  private activePackageChanged = false;
  private packagesLoading = false;
  private packageActivating = false;

  constructor(
    private progressBarState: ProgressBarState,
    private sideBarTabViewState: TabViewState,
    private modelTreeState: ModelTreeState,
    private editorTabViewState: EditorTabViewState,
    private uiState: UIState,
    private architectApi: IArchitectApi,
    private dialogStack: IDialogStackState,
  ) {}

  @computed
  get activePackage(): IPackage | undefined {
    return this.packages.find(pkg => pkg.id === this.activePackageId);
  }

  *loadPackages(): Generator<Promise<any>, void, any> {
    if (this.packagesLoading) {
      return;
    }
    this.packagesLoading = true;
    try {
      const packagesInfo = yield this.architectApi.getPackages();
      this.packages = packagesInfo.packages ?? [];
      if (packagesInfo.activePackageId) {
        yield* this.setActivePackage(packagesInfo.activePackageId)();
        this.activePackageChanged = true;
      }
    } finally {
      this.packagesLoading = false;
    }
  }

  private setActivePackage(packageId: string) {
    return function* (this: PackagesState): Generator<any, void, any> {
      yield* this.checkPackageVersion(packageId);
      this.progressBarState.isWorking = true;
      try {
        yield this.architectApi.setActivePackage(packageId);
        this.activePackageId = packageId;
        yield* this.reloadPackages();
        yield* this.modelTreeState.loadPackageNodes();
        this.sideBarTabViewState.showModelTree();
      } finally {
        this.progressBarState.isWorking = false;
      }
    }.bind(this);
  }

  setActivePackageClick(packageId: string) {
    return function* (this: PackagesState): Generator<any, void, any> {
      if (this.packageActivating || this.packagesLoading) {
        return;
      }
      this.packageActivating = true;
      try {
        const proceed: boolean = yield* this.editorTabViewState.closeAllEditors()();
        if (!proceed) {
          return;
        }
        yield* this.setActivePackage(packageId)();
        if (this.activePackageChanged) {
          this.uiState.clearExpandedNodes();
        }
        this.activePackageChanged = true;
      } finally {
        this.packageActivating = false;
      }
    }.bind(this);
  }

  private *checkPackageVersion(packageId: string): Generator<any, void, any> {
    const pendingUpdates: IPackageVersionInfo[] =
      yield this.architectApi.checkPackageVersion(packageId);
    if (pendingUpdates.length === 0) {
      return;
    }
    const versions = pendingUpdates
      .map(pkg =>
        T(
          '{0}: database {1}, package {2}',
          'packages_update_version',
          pkg.name,
          pkg.databaseVersion,
          pkg.version,
        ),
      )
      .join('\n');
    const answer: YesNoResult = yield askYesNoQuestion(
      this.dialogStack,
      T('Update Database', 'packages_update_title'),
      T(
        'The following packages have pending database updates:\n{0}\nDo you want to update the database now?',
        'packages_update_question',
        versions,
      ),
      { showCancel: false },
    );
    if (answer !== YesNoResult.Yes) {
      return;
    }
    this.progressBarState.isWorking = true;
    try {
      yield this.architectApi.updatePackageDatabase(packageId);
    } finally {
      this.progressBarState.isWorking = false;
    }
  }

  @action
  selectPackage(packageId: string) {
    this.selectedPackageId = packageId;
  }

  createPackage(name: string) {
    return function* (this: PackagesState): Generator<any, void, any> {
      const proceed: boolean = yield* this.editorTabViewState.closeAllEditors()();
      if (!proceed) {
        return;
      }
      this.progressBarState.isWorking = true;
      try {
        const createdPackage: IPackage = yield this.architectApi.createPackage(name);
        yield* this.reloadPackages();
        this.selectedPackageId = createdPackage.id;
        this.sideBarTabViewState.showModelTree();
      } finally {
        this.progressBarState.isWorking = false;
      }
    }.bind(this);
  }

  deletePackage(packageId: string) {
    return function* (this: PackagesState): Generator<any, void, any> {
      if (packageId === this.activePackageId) {
        const proceed: boolean = yield* this.editorTabViewState.closeAllEditors()();
        if (!proceed) {
          return;
        }
      }
      this.progressBarState.isWorking = true;
      try {
        yield this.architectApi.deletePackage(packageId);
        yield* this.reloadPackages();
      } catch (error) {
        // The server may have unloaded the active package before the delete failed.
        yield* this.reloadPackages();
        throw error;
      } finally {
        this.progressBarState.isWorking = false;
      }
    }.bind(this);
  }

  updateReferences(packageId: string, referencedPackageIds: string[]) {
    return function* (this: PackagesState): Generator<any, void, any> {
      // The server reloads the package, so open editors would point at stale items.
      const proceed: boolean = yield* this.editorTabViewState.closeAllEditors()();
      if (!proceed) {
        return;
      }
      this.progressBarState.isWorking = true;
      try {
        yield this.architectApi.updatePackageReferences(packageId, referencedPackageIds);
        yield* this.modelTreeState.loadPackageNodes();
      } finally {
        this.progressBarState.isWorking = false;
      }
    }.bind(this);
  }

  *reloadPackages(): Generator<Promise<any>, void, any> {
    const previousActivePackageId = this.activePackageId;
    const packagesInfo: IPackagesInfo = yield this.architectApi.getPackages();
    this.packages = packagesInfo.packages ?? [];
    this.activePackageId = packagesInfo.activePackageId ?? undefined;
    if (!this.packages.some(x => x.id === this.selectedPackageId)) {
      this.selectedPackageId = undefined;
    }
    if (this.activePackageId !== previousActivePackageId) {
      this.uiState.clearExpandedNodes();
      this.activePackageChanged = true;
      yield* this.modelTreeState.loadPackageNodes();
    }
  }
}
