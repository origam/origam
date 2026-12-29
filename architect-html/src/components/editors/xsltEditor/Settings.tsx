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
import { T } from '@/main';
import { flow, runInAction } from 'mobx';
import SinglePropertyEditor from '@editors/propertyEditor/SinglePropertyEditor.tsx';
import { EditorProperty } from '@editors/gridEditor/EditorProperty.ts';
import { FilterableSelect } from '@editors/propertyEditor/FilterableSelect';
import {
  isSchemaItemId,
  OpenReferenceButton,
} from '@editors/propertyEditor/OpenReferenceButton.tsx';

export const Settings = observer(({ editorState }: { editorState: XsltEditorState }) => {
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
    label: string,
    propertyName: 'sourceDataStructureId' | 'targetDataStructureId' | 'ruleSetId',
    dataTestId: string,
  ) {
    const schemaItemId = editorState[propertyName];
    const isRuleSet = propertyName === 'ruleSetId';
    return (
      <div className={S.inputRow}>
        <div>{label}</div>
        <div className={S.selectWithOpenButton}>
          <FilterableSelect
            disabled={editorState.isLoadingDropDown}
            className={S.structureSelect}
            options={isRuleSet ? editorState.ruleSets : editorState.datastructures}
            selectedValue={schemaItemId ?? ''}
            onOpen={() =>
              flow(() => (isRuleSet ? editorState.updateRuleSets() : editorState.loadSettings()))()
            }
            onChange={value =>
              runInAction(() => {
                editorState[propertyName] = value || undefined;
                if (propertyName === 'targetDataStructureId') {
                  editorState.ruleSetId = undefined;
                  editorState.ruleSets = [];
                }
              })
            }
            dataTestId={`xslt-${dataTestId}`}
          />
          {isSchemaItemId(schemaItemId) && (
            <OpenReferenceButton
              schemaItemId={schemaItemId}
              dataTestId={`xslt-settings-open-${dataTestId}`}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className={S.inputs}>
        {renderPropertyEditor(editorState.nameProperty, editorState.nameProperty?.name)}
        {renderPropertyEditor(editorState.idProperty, T('Id', 'xsl_editor_settings_id'))}
        {renderSelectWithOpenButton(
          T('Source Structure', 'source_structure_label'),
          'sourceDataStructureId',
          'source-structure',
        )}
        {editorState.targetStructureProperty
          ? renderPropertyEditor(
              editorState.targetStructureProperty,
              T('Target Structure', 'target_structure_label'),
            )
          : renderSelectWithOpenButton(
              T('Target Structure', 'target_structure_label'),
              'targetDataStructureId',
              'target-structure',
            )}
        {renderSelectWithOpenButton(T('Rule Set', 'rule_set_label'), 'ruleSetId', 'rule-set')}
      </div>
    </>
  );
});
