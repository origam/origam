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

import { IDataSource } from '@api/IArchitectApi';
import { TabViewState } from '@components/tabView/TabViewState';
import { EditorChanges } from '@components/editorTabView/EditorChanges';
import { flow, observable } from 'mobx';

export class ToolboxState {
  @observable.shallow accessor dataSources: IDataSource[];
  @observable accessor dataSourceError: string | null = null;
  @observable accessor name: string;
  @observable accessor selectedDataSourceId: string;
  @observable accessor isDirty: boolean = false;
  private topRevision = 0;
  private localTop: { name: string; selectedDataSourceId: string };
  pendingChanges?: EditorChanges;
  tabViewState: TabViewState = new TabViewState();
  onNameTopPropertiesChanged: ((warnings: string[]) => void) | undefined = undefined;

  constructor(
    dataSources: IDataSource[],
    name: string,
    public schemaExtensionId: string,
    selectedDataSourceId: string,
    public id: string,
    private updateTopProperties: () => () => Generator<Promise<any>, string[], any>,
  ) {
    this.dataSources = dataSources;
    this.name = name;
    this.selectedDataSourceId = selectedDataSourceId;
    this.localTop = { name, selectedDataSourceId };
  }

  captureTopProperties() {
    return {
      revision: this.topRevision,
      name: this.name,
      selectedDataSourceId: this.selectedDataSourceId,
    };
  }

  applyTopProperties(values: { name: string; selectedDataSourceId: string }, revision: number) {
    if (revision !== this.topRevision) return;
    this.name = values.name;
    this.selectedDataSourceId = values.selectedDataSourceId;
    this.localTop = { name: this.name, selectedDataSourceId: this.selectedDataSourceId };
  }

  selectedDataSourceIdChanged(value: string) {
    return function* (this: ToolboxState): Generator<Promise<any>, void, any> {
      this.selectedDataSourceId = value;
      this.localTop.selectedDataSourceId = value;
      this.topRevision++;
      const update = flow(this.updateTop.bind(this));
      const warnings = yield this.pendingChanges
        ? this.pendingChanges.runUpdate(update, this)
        : update();
      if (this.onNameTopPropertiesChanged) {
        this.onNameTopPropertiesChanged(warnings);
      }
    }.bind(this);
  }

  nameChanged(value: string) {
    return function* (this: ToolboxState): Generator<Promise<any>, void, any> {
      this.name = value;
      this.localTop.name = value;
      this.topRevision++;
      const update = flow(this.updateTop.bind(this));
      const warnings = yield this.pendingChanges
        ? this.pendingChanges.runUpdate(update, this)
        : update();
      if (this.onNameTopPropertiesChanged) {
        this.onNameTopPropertiesChanged(warnings);
      }
    }.bind(this);
  }
  private *updateTop(): Generator<Promise<any>, string[], any> {
    const revision = this.topRevision;
    const warnings = yield* this.updateTopProperties()();
    if (revision !== this.topRevision) {
      this.name = this.localTop.name;
      this.selectedDataSourceId = this.localTop.selectedDataSourceId;
    } else {
      this.localTop = { name: this.name, selectedDataSourceId: this.selectedDataSourceId };
    }
    return warnings;
  }
}
