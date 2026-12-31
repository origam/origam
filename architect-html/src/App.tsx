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

import '@/App.css';
import '@/colors.scss';
import { RootStoreContext, T } from '@/main';
import { AiAgentPanel } from '@/ai/AiAgentPanel';
import { EditorTabView } from '@components/editorTabView/EditorTabView';
import ModelTree from '@components/modelTree/ModelTree';
import { Packages } from '@components/packages/Packages';
import Properties from '@components/properties/Properties';
import { TabView } from '@components/tabView/TabView';
import TopBar from '@components/topBar/TopBar';
import TopLayout from '@components/topLayout/TopLayout';
import { ApplicationDialogStack } from '@dialogs/DialogStack';
import { NotificationContainer } from '@components/notification/NotificationContainer';
import { runInFlowWithHandler } from '@errors/runInFlowWithHandler';
import { observer } from 'mobx-react-lite';
import { useContext, useEffect } from 'react';
import Output from '@components/properties/Output.tsx';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { isSaveShortcut } from '@/utils/keyShortcuts';
import { canSave } from '@components/editorTabView/ITabState';
import {
  AI_PANEL_MAX_WIDTH,
  AI_PANEL_MIN_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
} from '@stores/UiState';

const App = observer(() => {
  const rootStore = useContext(RootStoreContext);
  const activePackage = rootStore.packagesState.activePackage;
  const windowTitle = activePackage
    ? T(
        'ORIGAM Architect - {0} ({1})',
        'app_title_package',
        activePackage.name,
        activePackage.version,
      )
    : T('ORIGAM Architect', 'app_title');

  useEffect(() => {
    document.title = windowTitle;
  }, [windowTitle]);

  useEffect(() => {
    runInFlowWithHandler(rootStore.errorDialogController)({
      generator: rootStore.packagesState.loadPackages.bind(rootStore.packagesState),
    });
  }, [rootStore.errorDialogController, rootStore.packagesState]);

  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      return false;
    };
    document.addEventListener('contextmenu', handleContextMenu);
    return () => {
      document.removeEventListener('contextmenu', handleContextMenu);
    };
  }, []);

  useEffect(() => {
    const selectInputOnFocus = (event: FocusEvent) => {
      const input = event.target;
      if (
        input instanceof HTMLInputElement &&
        ['text', 'search', 'number', 'email', 'password', 'tel', 'url'].includes(input.type)
      ) {
        input.select();
        input.scrollLeft = 0;
      }
    };
    document.addEventListener('focusin', selectInputOnFocus);
    return () => document.removeEventListener('focusin', selectInputOnFocus);
  }, []);

  useKeyboardShortcuts([
    {
      predicate: isSaveShortcut,
      handler: () => {
        (document.activeElement as HTMLElement | null)?.blur();
        const activeEditor = rootStore.editorTabViewState.activeEditorState;
        if (!activeEditor || !canSave(activeEditor)) return;
        runInFlowWithHandler(rootStore.errorDialogController)({
          generator: function* () {
            rootStore.progressBarState.isWorking = true;
            try {
              yield* activeEditor.save();
            } finally {
              rootStore.progressBarState.isWorking = false;
            }
          },
        });
      },
    },
  ]);

  return (
    <>
      <TopLayout
        topToolBar={<TopBar />}
        editorArea={<EditorTabView />}
        sideBarWidth={rootStore.uiState.sidebarWidth}
        onSideBarWidthChange={width => rootStore.uiState.setSidebarWidth(width)}
        minSideBarWidth={SIDEBAR_MIN_WIDTH}
        maxSideBarWidth={SIDEBAR_MAX_WIDTH}
        aiPanel={<AiAgentPanel onClose={() => rootStore.uiState.toggleAiPanel()} />}
        aiPanelVisible={rootStore.uiState.aiPanelVisible}
        aiPanelWidth={rootStore.uiState.aiPanelWidth}
        onAiPanelWidthChange={width => rootStore.uiState.setAiPanelWidth(width)}
        minAiPanelWidth={AI_PANEL_MIN_WIDTH}
        maxAiPanelWidth={AI_PANEL_MAX_WIDTH}
        sideBar={
          <TabView
            width={rootStore.uiState.sidebarWidth}
            state={rootStore.sideBarTabViewState}
            items={[
              {
                label: T('Packages', 'app_packages'),
                node: <Packages />,
              },
              {
                label: T('Model', 'app_model'),
                node: <ModelTree />,
              },
              {
                label: T('Properties', 'app_properties'),
                node: <Properties />,
              },
              {
                label: T('Output', 'app_output'),
                node: <Output />,
              },
            ]}
          />
        }
      />
      <ApplicationDialogStack />
      <NotificationContainer />
    </>
  );
});

export default App;
