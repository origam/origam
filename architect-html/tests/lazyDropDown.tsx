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

import { createRoot } from 'react-dom/client';
import { flow, runInAction } from 'mobx';
import { RootStoreContext } from '../src/main';
import { GridEditorState } from '../src/components/editors/gridEditor/GridEditorState';
import { EditorProperty } from '../src/components/editors/gridEditor/EditorProperty';
import { DesignSurfaceState } from '../src/components/editors/designerEditor/common/DesignSurfaceState';
import PropertyEditor from '../src/components/editors/propertyEditor/PropertyEditor';
import type {
  IArchitectApi,
  IApiEditorProperty,
  IDesignerEditorData,
  IDropDownRequest,
} from '../src/API/IArchitectApi';
import type { Component } from '../src/components/editors/designerEditor/common/designerComponents/Component';
import type { IEditorNode } from '../src/components/editorTabView/EditorTabViewState';
import type { ModelTreeState } from '../src/components/modelTree/ModelTreeState';
import type { IPropertyManager } from '../src/components/editors/propertyEditor/IPropertyManager';
import { observer } from 'mobx-react-lite';
import { canSave } from '../src/components/editorTabView/ITabState';

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((success, failure) => {
    resolve = success;
    reject = failure;
  });
  return { promise, resolve, reject };
}

function property(name: string, type = 'string', value: string | number = 'Original') {
  return new EditorProperty({
    name,
    type,
    value,
    dropDownValues: [{ name: 'Existing label', value }],
    dropDownError: null,
    readOnly: false,
    errors: [],
    category: 'Data',
    description: '',
    controlPropertyId: null,
  } as IApiEditorProperty);
}

export function setup(scenario: 'grid' | 'designer' | 'enum' = 'grid') {
  const update = deferred();
  const options = deferred();
  const requests: IDropDownRequest[] = [];
  const events: string[] = [];
  const name = property('Name');
  const choice = property(
    'Choice',
    scenario === 'enum' ? 'enum' : 'looukup',
    scenario === 'enum' ? 'First' : 1,
  );
  if (scenario === 'enum') choice.dropDownValues = [{ name: 'First', value: 0 }];
  let failOptions = false;
  let responseError = false;
  const getDropDownValues = async (request: IDropDownRequest) => {
    requests.push(request);
    events.push('options');
    await options.promise;
    if (failOptions) throw new Error('Options unavailable');
    if (responseError) return { values: [], error: 'Options unavailable' };
    // Deliberately omit the current value: its label must still be preserved.
    return { values: [{ name: 'Fresh option', value: 2 }], error: null };
  };
  const api = {
    getDropDownValues,
    updateProperties: async () => {
      events.push('update');
      await update.promise;
      events.push('updated');
      return { isDirty: true, propertyUpdates: [] };
    },
  } as unknown as IArchitectApi;
  const grid = new GridEditorState(
    'owner-tab',
    { origamId: 'owner-editor' } as IEditorNode,
    [name, choice],
    false,
    api,
    {} as ModelTreeState,
  );
  let manager: IPropertyManager = grid;
  let surface: DesignSurfaceState | undefined;
  const otherChoice = property('Choice', 'looukup', 99);
  if (scenario === 'designer') {
    surface = new DesignSurfaceState(
      {} as IDesignerEditorData,
      function* () {
        events.push('update');
        yield update.promise;
        events.push('updated');
        // The section designer rebuilds components in its existing update lifecycle.
        surface!.components = [
          {
            id: 'owner-component',
            properties: [property('Name'), property('Choice', 'looukup', 1)],
          },
          { id: 'other-component', properties: [otherChoice] },
        ] as Component[];
      },
      flow(function* () {}),
      undefined,
      { schemaItemId: 'owner-editor', getValues: getDropDownValues, pendingUpdates: () => [] },
    );
    runInAction(() => {
      surface!.components = [
        { id: 'owner-component', properties: [name, choice] },
        { id: 'other-component', properties: [otherChoice] },
      ] as Component[];
      surface!.selectedComponent = surface!.components[0];
    });
    manager = surface;
  }
  const rootStore = {
    // Deliberately different from the editor/component that owns the input.
    editorTabViewState: {
      activeEditorState: {
        origamId: 'other-editor',
        componentProvider: { selectedComponent: { id: 'other-component' } },
      },
    },
    uiState: { isPropertySectionCollapsed: () => false },
  };
  const View = observer(() => (
    <PropertyEditor
      properties={surface ? surface.components[0].properties : grid.properties}
      propertyManager={manager}
    />
  ));
  createRoot(document.getElementById('root')!).render(
    <RootStoreContext.Provider value={rootStore as any}>
      <View />
    </RootStoreContext.Provider>,
  );
  return {
    events,
    requests,
    releaseUpdate: update.resolve,
    releaseOptions: options.resolve,
    failUpdate: () => update.reject(new Error('Update unavailable')),
    failOptions: () => {
      failOptions = true;
      options.resolve();
    },
    returnError: () => {
      responseError = true;
      options.resolve();
    },
    recover: () => {
      failOptions = false;
      responseError = false;
    },
    queueUnsentValue: () => grid.setUnsentValue(name, 'Pending value'),
    changeSelection: () =>
      runInAction(() => {
        if (surface) surface.selectedComponent = surface.components[1];
      }),
    read: () => ({
      busy: manager.isLoadingDropDown,
      canSave: canSave(grid),
      value: (surface?.components[0].properties[1] ?? choice).value,
      name: name.value,
      options: (surface?.components[0].properties[1] ?? choice).dropDownValues,
      otherOptions: otherChoice.dropDownValues,
    }),
  };
}
