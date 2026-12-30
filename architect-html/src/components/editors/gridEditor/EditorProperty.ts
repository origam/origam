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

import { computed, observable, reaction } from 'mobx';
import {
  IApiEditorProperty,
  IDropDownValue,
  IDropDownOptions,
  IPropertyChange,
  IPropertyUpdate,
  PropertyType,
  PropertyValue,
} from '@api/IArchitectApi';

export class EditorProperty implements IApiEditorProperty {
  name: string;
  @observable accessor type: PropertyType;
  @observable protected accessor _value: PropertyValue;
  @observable.shallow accessor dropDownValues: IDropDownValue[];
  @observable accessor dropDownError: string | null;
  category: string | null;
  description: string;
  controlPropertyId: string | null;
  @observable accessor readOnly: boolean;
  @observable accessor errors: string[];

  get value(): PropertyValue {
    return this._value;
  }

  set value(value: PropertyValue) {
    if (this.type === 'looukup' && value === '') {
      this._value = null;
    } else {
      this._value = value;
    }
  }

  @computed
  get error(): string | undefined {
    return this.errors.length === 0 ? undefined : this.errors.join('\n');
  }

  constructor(apiProperty: IApiEditorProperty) {
    this.name = apiProperty.name;
    this.controlPropertyId = apiProperty.controlPropertyId;
    this.type = apiProperty.type;
    this._value = apiProperty.value;
    this.dropDownValues = apiProperty.dropDownValues;
    this.dropDownError = apiProperty.dropDownError;
    this.category = apiProperty.category;
    this.description = apiProperty.description;
    this.readOnly = apiProperty.readOnly;
    this.errors = apiProperty.errors ?? [];
  }

  setDropDownOptions(options: IDropDownOptions) {
    const selectedValue =
      this.type === 'enum'
        ? (this.dropDownValues.find(option => option.name === this.value)?.value ?? this.value)
        : this.value;
    this.dropDownValues = preserveSelectedOptions(
      options.values,
      this.dropDownValues,
      selectedValue,
    );
    this.dropDownError = options.error;
  }

  update(propertyUpdate: IPropertyUpdate | undefined) {
    if (!propertyUpdate) {
      this.errors = [];
      return;
    }
    this.errors = propertyUpdate.errors ?? [];
    this.type = propertyUpdate.type;
    this.readOnly = propertyUpdate.readOnly;
    this.dropDownValues = propertyUpdate.dropDownValues;
    this.dropDownError = propertyUpdate.dropDownError;
    this.value = propertyUpdate.value;
  }
}

// A property update can finish while options are being fetched. Never offer that stale list.
export function* loadCurrentDropDownOptions(
  getValues: () => Promise<IDropDownOptions>,
  dependencies: () => unknown,
): Generator<Promise<IDropDownOptions>, IDropDownOptions, IDropDownOptions> {
  let invalidated = false;
  const dispose = reaction(dependencies, () => {
    invalidated = true;
  });
  try {
    const options = yield getValues();
    if (invalidated) throw new DOMException('', 'AbortError');
    return options;
  } finally {
    dispose();
  }
}

export function preserveSelectedOptions(
  values: IDropDownValue[],
  previous: IDropDownValue[],
  ...selectedValues: unknown[]
): IDropDownValue[] {
  const selected = new Set(selectedValues.map(String));
  const retained = previous.filter(
    option =>
      selected.has(String(option.value)) &&
      !values.some(value => String(value.value) === String(option.value)),
  );
  return [...retained, ...values];
}

export function toChanges(properties: IApiEditorProperty[]): IPropertyChange[] {
  return properties
    .filter(x => !x.readOnly)
    .map(x => {
      return {
        name: x.name,
        controlPropertyId: x.controlPropertyId,
        value: x.value === undefined || x.value === null ? null : x.value.toString(),
      };
    });
}
