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

import { RootStoreContext, T } from '@/main';
import S from '@components/editorTabView/EditorTabView.module.scss';
import { TabHeader } from '@components/editorTabView/TabHeader';
import { runInFlowWithHandler } from '@errors/runInFlowWithHandler';
import { observer } from 'mobx-react-lite';
import { useContext, useEffect, useMemo } from 'react';

export const EditorTabView = observer(() => {
  const rootStore = useContext(RootStoreContext);
  const state = rootStore.editorTabViewState;
  const editors = state.editorsContainers.map(x => x.state);
  const initializeOpenEditors = useMemo(() => state.initializeOpenEditors.bind(state), [state]);

  const run = runInFlowWithHandler(rootStore.errorDialogController);

  useEffect(() => {
    run({ generator: initializeOpenEditors });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (editors.length === 0) {
    const upgradedFileCount = rootStore.modelVersionStatus?.upgradedFileCount;
    if (!upgradedFileCount) {
      return null;
    }
    return (
      <div className={S.modelUpgraded} data-test-id="model-upgraded-message">
        <h2 className={S.modelUpgradedTitle}>
          {T('The model was upgraded', 'model_upgraded_title')}
        </h2>
        <p className={S.modelUpgradedText}>
          {T(
            'The model was saved by an older version of the Architect and was upgraded to the current version when the server started. Changed files: {0}.',
            'model_upgraded_message',
            upgradedFileCount,
          )}
        </p>
      </div>
    );
  }

  return (
    <div className={S.root}>
      <div className={S.tabs}>
        {editors.map(tab => (
          <TabHeader key={tab.tabId} tab={tab} />
        ))}
      </div>
      <div className={S.content}>
        {state.editorsContainers.map(editorContainer => (
          <div
            key={editorContainer.state.tabId}
            className={editorContainer.state.isActive ? S.visible : S.hidden}
          >
            {editorContainer.element}
          </div>
        ))}
      </div>
    </div>
  );
});
