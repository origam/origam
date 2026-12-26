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
import { IDropDownOptions, ICollectionMember, PropertyValue } from '@api/IArchitectApi';
import { EditorProperty } from '@editors/gridEditor/EditorProperty.ts';
import { CollectionEditorDialog } from '@editors/propertyEditor/CollectionEditorDialog.tsx';
import { ColorPropertyInput } from '@editors/propertyEditor/ColorPropertyInput.tsx';
import { IPropertyManager } from '@editors/propertyEditor/IPropertyManager.tsx';
import { FilterableSelect } from '@editors/propertyEditor/FilterableSelect.tsx';
import { NumericPropertyInput } from '@editors/propertyEditor/NumericPropertyInput.tsx';
import {
  isSchemaItemId,
  OpenReferenceButton,
} from '@editors/propertyEditor/OpenReferenceButton.tsx';
import S from '@editors/propertyEditor/SinglePropertyEditor.module.scss';
import { UntypedPropertyInput } from '@editors/propertyEditor/UntypedPropertyInput.tsx';
import { runInFlowWithHandler } from '@errors/runInFlowWithHandler.ts';
import { observer } from 'mobx-react-lite';
import { ReactNode, useContext, useRef, useState } from 'react';
import { VscCopy, VscEllipsis } from 'react-icons/vsc';

const NO_WHITESPACE_PROPERTIES = new Set(['Name', 'MappedObjectName']);
const stripWhitespace = (value: string) => value.replace(/\s+/gu, '');

const SinglePropertyEditor = observer(
  (props: { property: EditorProperty; propertyManager: IPropertyManager; compact?: boolean }) => {
    const rootStore = useContext(RootStoreContext);
    const [isOpeningCollection, setIsOpeningCollection] = useState(false);
    const dropDownRequest = useRef(0);

    const handleCopyToClipboard = async () => {
      if (props.property.value != null) {
        await navigator.clipboard.writeText(props.property.value.toString());
      }
    };

    const withCopyButton = (control: ReactNode) => (
      <div className={S.inputWithCopyButton}>
        <button
          type="button"
          className={S.copyButton}
          tabIndex={-1}
          onClick={handleCopyToClipboard}
          title={T('Copy to clipboard', 'property_copy_to_clipboard')}
        >
          <VscCopy />
        </button>
        {control}
      </div>
    );

    const onValueChange = (property: EditorProperty, value: PropertyValue) => {
      return runInFlowWithHandler(rootStore.errorDialogController)({
        generator: function* () {
          const parsedValue =
            property.type === 'enum' && typeof value === 'string' ? parseInt(value) : value;
          yield* props.propertyManager.onPropertyUpdated(property, parsedValue);
        },
      });
    };

    const openCollectionEditor = (property: EditorProperty) => {
      const propertyManager = props.propertyManager;
      setIsOpeningCollection(true);
      runInFlowWithHandler(rootStore.errorDialogController)({
        generator: function* () {
          try {
            const members = propertyManager.loadCollectionMembers
              ? yield* propertyManager.loadCollectionMembers(property)
              : ((property.value as ICollectionMember[] | null) ?? []);
            const closeDialog = rootStore.dialogStack.pushDialog(
              '',
              <CollectionEditorDialog
                propertyName={property.name}
                members={members}
                onClose={() => closeDialog()}
              />,
            );
          } finally {
            setIsOpeningCollection(false);
          }
        },
      });
    };

    const renderControl = (property: EditorProperty) => {
      if (property.type === 'collection') {
        return (
          <div className={S.inputWithCopyButton}>
            <input
              type="text"
              disabled
              data-test-id={`property-input-${property.name}`}
              value={T('(Collection)', 'property_collection')}
            />
            <button
              type="button"
              className={S.collectionButton}
              disabled={isOpeningCollection}
              onClick={() => openCollectionEditor(property)}
              title={T('Show the items', 'property_collection_open')}
              data-test-id={`property-collection-${property.name}`}
            >
              <VscEllipsis />
            </button>
          </div>
        );
      }

      if (
        property.type === 'enum' ||
        property.type === 'looukup' ||
        property.type === 'fieldBinding'
      ) {
        const selectedValue =
          property.type === 'enum'
            ? (property.selectedOption?.value ?? property.value ?? '')
            : (property.value ?? '');
        const dropDownSource = props.propertyManager.getDropDownRequest?.(property);
        const select = (
          <FilterableSelect
            onOpen={() =>
              runInFlowWithHandler(rootStore.errorDialogController)({
                generator: function* () {
                  const requestId = ++dropDownRequest.current;
                  const editor = rootStore.editorTabViewState.activeEditorState;
                  if (!dropDownSource && !editor?.origamId) return;
                  const componentId = editor?.componentProvider?.selectedComponent?.id;
                  const options: IDropDownOptions = yield rootStore.architectApi.getDropDownValues(
                    dropDownSource ?? {
                      source: 'Property',
                      schemaItemId: editor!.origamId!,
                      propertyName: property.name,
                      controlSetItemId: componentId,
                    },
                  );
                  if (requestId !== dropDownRequest.current) return;
                  property.dropDownValues = options.values;
                  property.dropDownError = options.error;
                  return options;
                },
              })
            }
            options={property.dropDownValues}
            error={property.dropDownError}
            editScope={`${property.ownerId ?? ''}:${property.name}`}
            selectedValue={selectedValue}
            selectedOption={property.selectedOption}
            preferMatchingOption={property.allowCustomValue}
            allowCustomValue={property.type === 'fieldBinding' || property.allowCustomValue}
            disabled={property.readOnly}
            dataTestId={`property-select-${property.name}`}
            onChange={value => onValueChange(property, value)}
          />
        );
        // Bound fields and converter lookups hold text, not a model reference.
        if (
          property.type !== 'looukup' ||
          property.allowCustomValue ||
          !isSchemaItemId(property.value)
        ) {
          return select;
        }
        return (
          <div className={S.inputWithCopyButton}>
            <OpenReferenceButton
              schemaItemId={property.value}
              dataTestId={`property-open-${property.name}`}
              tabIndex={-1}
            />
            {select}
          </div>
        );
      }

      if (property.type === 'boolean') {
        return (
          <div className={S.checkboxContainer}>
            <input
              type="checkbox"
              checked={property.value as boolean}
              onChange={e => onValueChange(property, e.target.checked)}
              disabled={property.readOnly}
              data-test-id={`property-checkbox-${property.name}`}
              className={S.checkbox}
            />
          </div>
        );
      }

      if (property.type === 'integer' || property.type === 'float') {
        return withCopyButton(
          <NumericPropertyInput
            property={property}
            type={property.type}
            onChange={value => onValueChange(property, value)}
          />,
        );
      }

      if (property.type === 'color') {
        return withCopyButton(
          <ColorPropertyInput
            property={property}
            onChange={value => onValueChange(property, value)}
          />,
        );
      }

      if (property.type === 'untyped') {
        return withCopyButton(
          <UntypedPropertyInput
            property={property}
            onChange={value => onValueChange(property, value)}
          />,
        );
      }

      return withCopyButton(
        <input
          type="text"
          disabled={property.readOnly}
          data-test-id={`property-input-${property.name}`}
          value={property.value != null ? String(property.value) : ''}
          onChange={e => {
            const next = NO_WHITESPACE_PROPERTIES.has(property.name)
              ? stripWhitespace(e.target.value)
              : e.target.value;
            onValueChange(property, next);
          }}
          title={property.value != null ? property.value.toString() : ''}
        />,
      );
    };

    return <div className={S.root}>{renderControl(props.property)}</div>;
  },
);

export default SinglePropertyEditor;
