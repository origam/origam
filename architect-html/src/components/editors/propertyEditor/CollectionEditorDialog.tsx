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

import { RootStoreContext, T } from '@/main.tsx';
import Button from '@components/Button/Button';
import { ModalWindow } from '@dialogs/ModalWindow';
import S from '@editors/propertyEditor/CollectionEditorDialog.module.scss';
import { CollectionEditorState } from '@editors/propertyEditor/CollectionEditorState.ts';
import { FilterableSelect } from '@editors/propertyEditor/FilterableSelect.tsx';
import PropertyEditor from '@editors/propertyEditor/PropertyEditor.tsx';
import { runInFlowWithHandler } from '@errors/runInFlowWithHandler.ts';
import cn from 'classnames';
import { observer } from 'mobx-react-lite';
import { useContext } from 'react';

const UnspecifiedAncestorNotificationKey = 'unspecified-ancestor';
const UnspecifiedAncestorNotificationDurationMs = 6000;

export const CollectionEditorDialog = observer(
  (props: { editorState: CollectionEditorState; onClose: () => void }) => {
    const { editorState } = props;
    const { errorDialogController, notificationState } = useContext(RootStoreContext);
    const run = runInFlowWithHandler(errorDialogController);
    const selectedMember = editorState.selectedMember;
    const removableId = selectedMember?.id;
    const readOnlyReason = (selectedMember ?? editorState.unspecifiedMember)?.readOnlyReason;

    const runWithChosenAncestor = (action: () => void) => {
      if (!editorState.hasUnspecifiedMember) {
        action();
        return;
      }
      editorState.selectMember(editorState.members.length - 1);
      notificationState.pushActionResult({
        key: UnspecifiedAncestorNotificationKey,
        durationMs: UnspecifiedAncestorNotificationDurationMs,
        kind: 'error',
        title: T('The ancestor is not chosen', 'collection_editor_unspecified_title'),
        subtitle: T(
          'Choose it in the Ancestor field or remove the row',
          'collection_editor_unspecified_subtitle',
        ),
      });
    };

    const runUnlessLoadingOptions = (action: () => void) => {
      if (editorState.optionRequestCount === 0) {
        action();
      }
    };

    const close = (afterClose?: () => void) =>
      runUnlessLoadingOptions(() =>
        run({
          action: async () => {
            await editorState.waitForChanges();
            runWithChosenAncestor(() => {
              props.onClose();
              afterClose?.();
            });
          },
        }),
      );

    return (
      <ModalWindow
        title={T('{0} Collection Editor', 'collection_editor_title', editorState.propertyName)}
        buttonsCenter={
          <button data-test-id="collection-editor-close" onClick={() => close()}>
            {T('Close', 'wizard_close')}
          </button>
        }
      >
        <div className={S.content} data-test-id="collection-editor">
          <div className={S.column}>
            <div className={S.label}>{T('Members:', 'collection_editor_members')}</div>
            <div className={S.members} role="listbox">
              {editorState.members.map((member, index) => (
                <button
                  type="button"
                  key={member.id ?? index}
                  role="option"
                  aria-selected={index === editorState.selectedIndex}
                  className={cn(S.member, { [S.selected]: index === editorState.selectedIndex })}
                  onClick={() => runUnlessLoadingOptions(() => editorState.selectMember(index))}
                  data-test-id={`collection-member-${member.name}`}
                >
                  {member.name}
                </button>
              ))}
            </div>
            {editorState.newMembers.length > 0 && (
              <>
                {!editorState.unspecifiedMember && (
                  <FilterableSelect
                    options={editorState.newMembers}
                    selectedValue={editorState.selectedNewMember}
                    dataTestId="collection-editor-new-member"
                    onChange={value => editorState.selectNewMember(value)}
                  />
                )}
                <Button
                  type="secondary"
                  isCompact
                  title={T('Add', 'collection_editor_add')}
                  isDisabled={editorState.isChangingMembers}
                  onClick={() =>
                    runUnlessLoadingOptions(() =>
                      runWithChosenAncestor(() => run({ generator: editorState.addMember() })),
                    )
                  }
                  dataTestId="collection-editor-add"
                />
              </>
            )}
            {removableId && (
              <Button
                type="secondary"
                isCompact
                title={T('Remove', 'collection_editor_remove')}
                isDisabled={editorState.isChangingMembers || !!readOnlyReason}
                onClick={() =>
                  runUnlessLoadingOptions(() =>
                    run({ generator: editorState.removeMember(removableId) }),
                  )
                }
                dataTestId="collection-editor-remove"
              />
            )}
          </div>
          <div className={cn(S.column, S.propertiesColumn)}>
            <div className={S.label}>{T('Properties:', 'collection_editor_properties')}</div>
            {readOnlyReason && (
              <div className={S.readOnlyReason} data-test-id="collection-editor-read-only">
                {readOnlyReason}
              </div>
            )}
            <div className={S.properties}>
              {selectedMember && (
                <PropertyEditor
                  key={selectedMember.id ?? editorState.selectedIndex}
                  properties={selectedMember.properties}
                  propertyManager={editorState}
                  leaveDialog={close}
                />
              )}
            </div>
          </div>
        </div>
      </ModalWindow>
    );
  },
);
