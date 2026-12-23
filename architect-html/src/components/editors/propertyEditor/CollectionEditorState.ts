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

import { IArchitectApi, ICollectionData, IDropDownValue, PropertyValue } from '@api/IArchitectApi';
import { EditorProperty, toChanges } from '@editors/gridEditor/EditorProperty';
import { IPropertyManager } from '@editors/propertyEditor/IPropertyManager';
import { action, computed, observable } from 'mobx';

interface ICollectionEditorMember {
  id: string | null;
  name: string;
  properties: EditorProperty[];
}

type CollectionRequest = Generator<Promise<ICollectionData>, void, ICollectionData>;

export class CollectionEditorState implements IPropertyManager {
  @observable.ref accessor members: ICollectionEditorMember[] = [];
  @observable.ref accessor newMembers: IDropDownValue[] = [];
  @observable accessor selectedIndex = 0;
  @observable accessor selectedNewMember = '';
  @observable accessor isChangingMembers = false;
  private lastRequest: Promise<unknown> = Promise.resolve();

  constructor(
    private schemaItemId: string,
    public propertyName: string,
    private architectApi: IArchitectApi,
    private onDataReceived: (data: ICollectionData) => void,
  ) {}

  @computed
  get selectedMember(): ICollectionEditorMember | undefined {
    return this.members[this.selectedIndex];
  }

  @action
  selectMember(index: number) {
    this.selectedIndex = index;
  }

  @action
  selectNewMember(newMember: string) {
    this.selectedNewMember = newMember;
  }

  *load(): CollectionRequest {
    yield* this.send(() => this.architectApi.getCollection(this.schemaItemId, this.propertyName));
  }

  *addMember(): CollectionRequest {
    yield* this.changeMembers(() =>
      this.architectApi.addCollectionMember(
        this.schemaItemId,
        this.propertyName,
        this.selectedNewMember,
      ),
    );
    this.selectedIndex = this.members.length - 1;
  }

  *removeMember(memberId: string): CollectionRequest {
    yield* this.changeMembers(() =>
      this.architectApi.removeCollectionMember(this.schemaItemId, this.propertyName, memberId),
    );
    this.selectedIndex = Math.max(0, Math.min(this.selectedIndex, this.members.length - 1));
  }

  *onPropertyUpdated(property: EditorProperty, value: PropertyValue): CollectionRequest {
    const memberId = this.selectedMember!.id!;
    property.value = value;
    const changes = toChanges([property]);
    yield* this.send(() =>
      this.architectApi.updateCollectionMember(
        this.schemaItemId,
        this.propertyName,
        memberId,
        changes,
      ),
    );
  }

  private *changeMembers(request: () => Promise<ICollectionData>): CollectionRequest {
    this.isChangingMembers = true;
    try {
      yield* this.send(request);
    } finally {
      this.isChangingMembers = false;
    }
  }

  private *send(request: () => Promise<ICollectionData>): CollectionRequest {
    const currentRequest = this.lastRequest.then(request, request);
    this.lastRequest = currentRequest;
    const data = yield currentRequest;
    if (currentRequest !== this.lastRequest) {
      return;
    }
    this.members = data.members.map(member => ({
      ...member,
      properties: member.properties.map(property => new EditorProperty(property)),
    }));
    this.newMembers = data.newMembers;
    if (!data.newMembers.some(newMember => newMember.value === this.selectedNewMember)) {
      this.selectedNewMember = data.newMembers[0]?.value ?? '';
    }
    this.onDataReceived(data);
  }
}
