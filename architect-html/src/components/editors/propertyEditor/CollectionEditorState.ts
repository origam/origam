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

import {
  IArchitectApi,
  ICollectionData,
  ICollectionMember,
  IDropDownValue,
  PropertyValue,
} from '@api/IArchitectApi';
import {
  EditorProperty,
  loadCurrentDropDownOptions,
  toChanges,
} from '@editors/gridEditor/EditorProperty';
import { IPropertyManager } from '@editors/propertyEditor/IPropertyManager';
import { action, computed, observable } from 'mobx';

const EmptyId = '00000000-0000-0000-0000-000000000000';

interface ICollectionEditorMember {
  id: string | null;
  name: string;
  readOnlyReason: string | null;
  properties: EditorProperty[];
}

type CollectionRequest = Generator<Promise<unknown>, void, ICollectionData>;

function toEditorMember(member: ICollectionMember): ICollectionEditorMember {
  return {
    ...member,
    id: member.id === EmptyId ? null : member.id,
    properties: member.properties.map(property => new EditorProperty(property)),
  };
}

export class CollectionEditorState implements IPropertyManager {
  @observable.ref private accessor addedMembers: ICollectionEditorMember[] = [];
  @observable.ref accessor unspecifiedMember: ICollectionEditorMember | null = null;
  @observable private accessor isUnspecifiedMemberShown = false;
  @observable.ref accessor newMembers: IDropDownValue[] = [];
  @observable private accessor requestedIndex = 0;
  @observable accessor selectedNewMember = '';
  @observable accessor isChangingMembers = false;
  @observable.ref private accessor lastChange: Promise<void> | undefined;
  optionRequestCount = 0;
  private confirmedData!: ICollectionData;
  private isConfirmed = true;

  constructor(
    private schemaItemId: string,
    public propertyName: string,
    private architectApi: IArchitectApi,
    private onDataReceived: (data: ICollectionData) => void,
    private readCollection = () => architectApi.getCollection(schemaItemId, propertyName),
  ) {}

  @computed
  get members(): ICollectionEditorMember[] {
    return this.isUnspecifiedMemberShown
      ? [...this.addedMembers, this.unspecifiedMember!]
      : this.addedMembers;
  }

  @computed
  get hasUnspecifiedMember(): boolean {
    return this.isUnspecifiedMemberShown && !this.isChangingMembers;
  }

  @computed
  get hasPendingChanges(): boolean {
    return this.lastChange !== undefined;
  }

  @computed
  get selectedIndex(): number {
    return Math.min(this.requestedIndex, this.members.length - 1);
  }

  @computed
  get selectedMember(): ICollectionEditorMember | undefined {
    return this.members[this.selectedIndex];
  }

  @action
  selectMember(index: number) {
    this.requestedIndex = index;
  }

  @action
  selectNewMember(newMember: string) {
    this.selectedNewMember = newMember;
  }

  *load(): CollectionRequest {
    yield this.confirm(this.readCollection);
    this.showConfirmedData();
  }

  *addMember(): CollectionRequest {
    if (this.unspecifiedMember) {
      this.isUnspecifiedMemberShown = true;
    } else {
      yield* this.sendNewMember(this.selectedNewMember);
    }
    this.requestedIndex = this.members.length - 1;
  }

  *removeMember(memberId: string): CollectionRequest {
    if (memberId === this.unspecifiedMember?.id) {
      this.isUnspecifiedMemberShown = false;
    } else {
      yield* this.changeMembers(() =>
        this.architectApi.removeCollectionMember(this.schemaItemId, this.propertyName, memberId),
      );
    }
  }

  *loadDropDownValues(property: EditorProperty): Generator<Promise<any>, void, any> {
    this.optionRequestCount++;
    try {
      yield this.waitForChanges();
      const member = this.selectedMember!;
      const shownProperty = member.properties.find(shown => shown.name === property.name)!;
      if (member === this.unspecifiedMember) {
        shownProperty.setDropDownOptions({ values: this.newMembers, error: null });
        return;
      }
      const options = yield* loadCurrentDropDownOptions(
        () =>
          this.architectApi.getDropDownValues({
            source: 'Property',
            schemaItemId: this.schemaItemId,
            propertyName: property.name,
            collectionName: this.propertyName,
            memberId: member.id!,
          }),
        () => this.selectedMember,
      );
      shownProperty.setDropDownOptions(options);
    } finally {
      this.optionRequestCount--;
    }
  }

  *onPropertyUpdated(property: EditorProperty, value: PropertyValue): CollectionRequest {
    const memberId = this.selectedMember!.id!;
    property.value = value;
    if (memberId === this.unspecifiedMember?.id) {
      yield* this.sendNewMember(String(value));
      this.isUnspecifiedMemberShown = false;
      return;
    }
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

  createCollectionEditor(property: EditorProperty): CollectionEditorState {
    const nestedData: ICollectionData = {
      value: null,
      members: property.value as ICollectionMember[],
      newMembers: [],
      unspecifiedMember: null,
      isDirty: false,
    };
    return new CollectionEditorState(
      this.schemaItemId,
      property.name,
      this.architectApi,
      () => {},
      async () => nestedData,
    );
  }

  async waitForChanges(): Promise<void> {
    while (this.lastChange) {
      await this.lastChange;
    }
  }

  *confirmChanges(): CollectionRequest {
    yield this.waitForChanges();
    if (!this.isConfirmed) {
      yield* this.load();
    }
  }

  private *sendNewMember(newMember: string): CollectionRequest {
    yield* this.changeMembers(() =>
      this.architectApi.addCollectionMember(this.schemaItemId, this.propertyName, newMember),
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
    const change = (this.lastChange ?? Promise.resolve()).then(() => this.confirmOrRevert(request));
    this.lastChange = change;
    try {
      yield change;
    } finally {
      if (change === this.lastChange) {
        this.lastChange = undefined;
        this.showConfirmedData();
      }
    }
  }

  private async confirmOrRevert(request: () => Promise<ICollectionData>): Promise<void> {
    this.isConfirmed = false;
    try {
      await this.confirm(request);
    } catch (error) {
      await this.confirm(this.readCollection).catch(() => {});
      throw error;
    }
  }

  private async confirm(request: () => Promise<ICollectionData>): Promise<void> {
    this.confirmedData = await request();
    this.isConfirmed = true;
  }

  private showConfirmedData() {
    const data = this.confirmedData;
    this.onDataReceived(data);
    this.addedMembers = data.members.map(toEditorMember);
    this.unspecifiedMember = data.unspecifiedMember && toEditorMember(data.unspecifiedMember);
    this.newMembers = data.newMembers;
    if (!data.newMembers.some(newMember => newMember.value === this.selectedNewMember)) {
      this.selectedNewMember = data.newMembers[0]?.value ?? '';
    }
  }
}
