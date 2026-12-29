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

import { IDataSource, IDropDownOptions, IDropDownValue } from '@api/IArchitectApi';
import { TabViewState } from '@components/tabView/TabViewState';
import { preserveSelectedOptions } from '@editors/gridEditor/EditorProperty';
import { flow, observable } from 'mobx';

export class ToolboxState {
  @observable.shallow accessor dataSources: IDropDownValue[];
  isLoadingDropDown: () => boolean = () => false;
  loadDataSourceOptions?: () => Generator<Promise<any>, IDropDownOptions | undefined, any>;
  pendingUpdates = new Set<Promise<string[]>>();
  @observable accessor name: string;
  @observable accessor selectedDataSourceId: string;
  @observable accessor isDirty: boolean = false;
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
    this.dataSources = dataSources.map(source => ({
      name: source.name,
      value: source.schemaItemId,
    }));
    this.name = name;
    this.selectedDataSourceId = selectedDataSourceId;
  }

  *loadDataSources(): Generator<Promise<any>, void, any> {
    if (!this.loadDataSourceOptions) return;
    const options = yield* this.loadDataSourceOptions();
    if (!options) return;
    this.dataSources = preserveSelectedOptions(
      options.values,
      this.dataSources,
      this.selectedDataSourceId,
    );
  }

  selectedDataSourceIdChanged(value: string) {
    return function* (this: ToolboxState) {
      if (this.isLoadingDropDown()) return;
      this.selectedDataSourceId = value;
      const warnings = yield* this.sendTopProperties();
      if (this.onNameTopPropertiesChanged) {
        this.onNameTopPropertiesChanged(warnings);
      }
    }.bind(this);
  }

  private *sendTopProperties(): Generator<Promise<string[]>, string[], string[]> {
    const update = flow(this.updateTopProperties())();
    this.pendingUpdates.add(update);
    try {
      return yield update;
    } finally {
      this.pendingUpdates.delete(update);
    }
  }

  nameChanged(value: string) {
    return function* (this: ToolboxState) {
      if (this.isLoadingDropDown()) return;
      this.name = value;
      const warnings = yield* this.sendTopProperties();
      if (this.onNameTopPropertiesChanged) {
        this.onNameTopPropertiesChanged(warnings);
      }
    }.bind(this);
  }
}
