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

import ActionPanel from '@/components/ActionPanel/ActionPanel';
import SaveButtonHOC from '@/components/SaveButtonHOC/SaveButtonHOC';
import { TabView } from '@/components/tabView/TabView';
import { TabViewState } from '@/components/tabView/TabViewState';
import { useDebouncedCallback } from '@/hooks/useDebouncedCallback';
import { RootStoreContext, T } from '@/main';
import CodeEditor from '@editors/codeEditor/CodeEditor';
import S from '@editors/DeploymentScriptsEditor/DeploymentScriptsEditor.module.scss';
import { GridEditorState, UnsentValueDelayMs } from '@editors/gridEditor/GridEditorState';
import PropertyEditor from '@editors/propertyEditor/PropertyEditor';
import { runInFlowWithHandler } from '@errors/runInFlowWithHandler';
import { observer } from 'mobx-react-lite';
import { useContext, useState } from 'react';

const DeploymentScriptsEditor = observer(({ editorState }: { editorState: GridEditorState }) => {
  const rootStore = useContext(RootStoreContext);
  const [tabViewState] = useState(() => new TabViewState());

  const sendUnsentValueLater = useDebouncedCallback(() => {
    runInFlowWithHandler(rootStore.errorDialogController)({
      generator: () => editorState.sendUnsentValue(),
    });
  }, UnsentValueDelayMs);

  const handleInputChange = (value: string | undefined) => {
    const textProperty = editorState.properties.find(x => x.name === 'CommandText')!;
    editorState.setUnsentValue(textProperty, value ?? '');
    sendUnsentValueLater();
  };

  return (
    <div className={S.root}>
      <TabView
        width={400}
        state={tabViewState}
        items={[
          {
            label: T('SQL', 'editor_DeploymentScripts_TabLabel_Sql'),
            node: (
              <div className={S.editorBox}>
                <ActionPanel
                  title={T(
                    'SQL Editor: {0}',
                    'editor_DeploymentScripts_ActionPanelTitle_Sql',
                    editorState.properties.find(x => x.name === 'Name')?.value || '',
                  )}
                  buttons={<SaveButtonHOC />}
                />
                <CodeEditor
                  defaultLanguage="sql"
                  value={(() => {
                    const value = editorState.properties.find(x => x.name === 'CommandText')?.value;
                    return typeof value === 'string' ? value : '';
                  })()}
                  readOnly={
                    editorState.isLoadingDropDown ||
                    editorState.properties.find(x => x.name === 'CommandText')?.readOnly
                  }
                  onChange={text => handleInputChange(text)}
                />
              </div>
            ),
          },
          {
            label: T('Settings', 'editor_DeploymentScripts_TabLabel_Settings'),
            node: (
              <div className={S.editorBox}>
                <ActionPanel
                  title={T(
                    'Settings: {0}',
                    'editor_DeploymentScripts_ActionPanelTitle_Settings',
                    editorState.properties.find(x => x.name === 'Name')?.value || '',
                  )}
                  buttons={<SaveButtonHOC />}
                />
                <div className={S.propertiesBox}>
                  <PropertyEditor
                    propertyManager={editorState}
                    properties={editorState.properties.filter(
                      x => !['CommandText', 'Inheritable', 'Ancestors'].includes(x.name),
                    )}
                  />
                </div>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
});

export default DeploymentScriptsEditor;
