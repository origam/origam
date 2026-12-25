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

import { observer } from 'mobx-react-lite';
import { XsltEditorState } from '@editors/gridEditor/XsltEditorState.ts';
import S from '@editors/xsltEditor/Settings.module.scss';
import { RootStoreContext, T } from '@/main';
import { runInAction } from 'mobx';
import { runInFlowWithHandler } from '@errors/runInFlowWithHandler.ts';
import { ReactNode, useContext } from 'react';
import SinglePropertyEditor from '@editors/propertyEditor/SinglePropertyEditor.tsx';
import { EditorProperty } from '@editors/gridEditor/EditorProperty.ts';
import { FilterableSelect } from '@editors/propertyEditor/FilterableSelect';
import {
  isSchemaItemId,
  OpenReferenceButton,
} from '@editors/propertyEditor/OpenReferenceButton.tsx';

export const Settings = observer(({ editorState }: { editorState: XsltEditorState }) => {
  const rootStore = useContext(RootStoreContext);

  const run = runInFlowWithHandler(rootStore.errorDialogController);
  const dataStructureOptions = editorState.datastructures.map(structure => ({
    name: structure?.name ?? '',
    value: structure?.schemaItemId ?? '',
  }));
  const ruleSetOptions = editorState.ruleSets.map(ruleSet => ({
    name: ruleSet?.name ?? '',
    value: ruleSet?.schemaItemId ?? '',
  }));

  function renderPropertyEditor(
    nameProperty: EditorProperty | undefined,
    label: string | undefined,
  ) {
    if (!nameProperty) {
      return null;
    }
    return (
      <div className={S.inputRow}>
        <div>{label}</div>
        <div className={S.propertyEditorContainer}>
          <SinglePropertyEditor
            property={nameProperty}
            propertyManager={editorState}
            compact={true}
          />
        </div>
      </div>
    );
  }

  function renderSelectWithOpenButton(
    select: ReactNode,
    schemaItemId: string | undefined,
    dataTestId: string,
  ) {
    return (
      <div className={S.selectWithOpenButton}>
        {select}
        {isSchemaItemId(schemaItemId) && (
          <OpenReferenceButton schemaItemId={schemaItemId} dataTestId={dataTestId} />
        )}
      </div>
    );
  }

  return (
    <>
      <div className={S.inputs}>
        {renderPropertyEditor(editorState.nameProperty, editorState.nameProperty?.name)}
        {renderPropertyEditor(editorState.idProperty, T('Id', 'xsl_editor_settings_id'))}
        <div className={S.inputRow}>
          <div>{T('Source Structure', 'source_structure_label')}</div>
          {renderSelectWithOpenButton(
            <FilterableSelect
              className={S.structureSelect}
              options={dataStructureOptions}
              error={editorState.dataStructuresError}
              selectedValue={editorState.sourceDataStructureId ?? ''}
              onOpen={() => run({ generator: () => editorState.loadSettings() })}
              onChange={value =>
                runInAction(() => {
                  editorState.sourceDataStructureId = value || undefined;
                })
              }
              dataTestId="xslt-source-structure"
            />,
            editorState.sourceDataStructureId,
            'xslt-settings-open-source-structure',
          )}
        </div>

        {editorState.targetStructureProperty ? (
          renderPropertyEditor(
            editorState.targetStructureProperty,
            T('Target Structure', 'target_structure_label'),
          )
        ) : (
          <div className={S.inputRow}>
            <div>{T('Target Structure', 'target_structure_label')}</div>
            {renderSelectWithOpenButton(
              <FilterableSelect
                className={S.structureSelect}
                options={dataStructureOptions}
                error={editorState.dataStructuresError}
                selectedValue={editorState.targetDataStructureId ?? ''}
                onOpen={() => run({ generator: () => editorState.loadSettings() })}
                onChange={value =>
                  runInAction(() => {
                    editorState.targetDataStructureId = value || undefined;
                    editorState.ruleSetId = undefined;
                    editorState.ruleSets = [];
                  })
                }
                dataTestId="xslt-target-structure"
              />,
              editorState.targetDataStructureId,
              'xslt-settings-open-target-structure',
            )}
          </div>
        )}

        <div className={S.inputRow}>
          <div>{T('Rule Set', 'rule_set_label')}</div>
          {renderSelectWithOpenButton(
            <FilterableSelect
              className={S.structureSelect}
              options={ruleSetOptions}
              error={editorState.ruleSetsError}
              selectedValue={editorState.ruleSetId ?? ''}
              onOpen={() => run({ generator: () => editorState.updateRuleSets() })}
              onChange={value =>
                runInAction(() => {
                  editorState.ruleSetId = value || undefined;
                })
              }
              dataTestId="xslt-rule-set"
            />,
            editorState.ruleSetId,
            'xslt-settings-open-rule-set',
          )}
        </div>
      </div>
    </>
  );
});
