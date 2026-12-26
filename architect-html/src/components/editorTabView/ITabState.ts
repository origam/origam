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

import { EditorChanges } from '@components/editorTabView/EditorChanges';
import { IComponentProvider } from '@editors/designerEditor/common/IComponentProvider';

export interface IValidationError {
  propertyName: string;
  error: string;
}

export interface ITabState {
  tabId: string;
  label: string;
  isActive: boolean;
  isDirty: boolean;
  pendingChanges?: EditorChanges;
  origamId?: string;
  validationErrors?: IValidationError[];
  warnings?: string[];
  componentProvider?: IComponentProvider;
  save(): Generator<Promise<any>, void, any>;
  dispose?(): void;
}

export function canSave(tabState: ITabState): boolean {
  return tabState.isDirty && !tabState.validationErrors?.length && !tabState.warnings?.length;
}
