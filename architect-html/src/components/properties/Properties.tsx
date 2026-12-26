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

import { EditorChangesContext } from '@components/editorTabView/EditorChanges';
import { RootStoreContext } from '@/main';
import S from '@components/properties/Properties.module.scss';
import PropertyEditor from '@editors/propertyEditor/PropertyEditor';
import { runInFlowWithHandler } from '@errors/runInFlowWithHandler';
import { observer } from 'mobx-react-lite';
import { useContext } from 'react';

const Properties = observer(() => {
  const rootStore = useContext(RootStoreContext);
  const propertiesState = rootStore.propertiesState;
  const provider = propertiesState.provider;
  const run = runInFlowWithHandler(rootStore.errorDialogController);

  return (
    <div data-test-id="properties" className={S.root}>
      {propertiesState.components.length ? (
        <select
          data-test-id="properties-component-select"
          className={S.componentSelect}
          title={propertiesState.getComponentLabel(propertiesState.selectedComponent ?? undefined)}
          value={propertiesState.selectedComponent?.id ?? ''}
          onChange={e => propertiesState.setSelectedComponent(e.target.value)}
        >
          {[undefined, ...propertiesState.components].map(component => (
            <option key={component?.id ?? 'None'} value={component?.id}>
              {propertiesState.getComponentLabel(component)}
            </option>
          ))}
        </select>
      ) : null}
      {/* Keyed and bound to its own provider so a pending edit cannot land in another tab. */}
      {provider && (
        <EditorChangesContext.Provider
          key={rootStore.editorTabViewState.activeEditorState?.tabId}
          value={provider.pendingChanges}
        >
          <PropertyEditor
            key={propertiesState.selectedComponent?.id}
            propertyManager={provider}
            properties={propertiesState.properties}
          />
        </EditorChangesContext.Provider>
      )}
      {propertiesState.verbs.length > 0 && (
        <div className={S.verbs}>
          {propertiesState.verbs.map(verb => (
            <button
              key={verb.id}
              type="button"
              className={S.verb}
              disabled={verb.disabled}
              data-test-id={`designer-verb-${verb.id}`}
              onClick={() => run({ generator: verb.action })}
            >
              {verb.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

export default Properties;
