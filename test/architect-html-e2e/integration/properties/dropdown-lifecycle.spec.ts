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

import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const frontend = path.resolve(__dirname, '../../../../architect-html');
const frontendRequire = createRequire(path.join(frontend, 'package.json'));
const ts = frontendRequire('typescript');
const { flow } = frontendRequire('mobx');
const cache = new Map<string, { exports: any }>();
function load(relativePath: string): any {
  const file = path.resolve(frontend, 'src', relativePath);
  const cached = cache.get(file);
  if (cached) return cached.exports;
  const module = { exports: {} };
  cache.set(file, module);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  new Function('require', 'module', 'exports', code)(
    (name: string) => {
      if (name === '@/main') return { T: (text: string) => text };
      const aliases = {
        '@components/': 'components/',
        '@editors/': 'components/editors/',
        '@api/': 'API/',
      };
      for (const [prefix, directory] of Object.entries(aliases)) {
        if (name.startsWith(prefix)) {
          const source = directory + name.slice(prefix.length);
          return load(source.endsWith('.ts') ? source : source + '.ts');
        }
      }
      if (name.startsWith('.')) {
        const source = path.relative(
          path.join(frontend, 'src'),
          path.resolve(path.dirname(file), name),
        );
        return load(source.endsWith('.ts') ? source : source + '.ts');
      }
      return frontendRequire(name);
    },
    module,
    module.exports,
  );
  return module.exports;
}
const { EditorChanges } = load('components/editorTabView/EditorChanges.ts');
const { EditorProperty } = load('components/editors/gridEditor/EditorProperty.ts');
const { GridEditorState } = load('components/editors/gridEditor/GridEditorState.ts');
const { XsltEditorState } = load('components/editors/gridEditor/XsltEditorState.ts');
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => {
    resolve = done;
  });
  return { promise, resolve };
}
function metadata(value = 'Old') {
  return {
    name: 'Choice',
    type: 'looukup',
    value,
    selectedOption: { name: value, value },
    allowCustomValue: false,
    readOnly: false,
    errors: [],
    dropDownError: null,
  };
}
function state(api: Record<string, unknown> = {}) {
  const property = new EditorProperty(metadata());
  const updates: string[] = [];
  const editor = new GridEditorState(
    'tab',
    { origamId: 'item' },
    [property],
    false,
    {
      async updateProperties(_id: string, changes: { value: string }[]) {
        updates.push(changes[0].value);
        return {
          isDirty: true,
          propertyUpdates: [{ ...metadata(changes[0].value), propertyName: 'Choice' }],
        };
      },
      async persistChanges() {},
      ...api,
    },
    { *reloadParentOf() {} },
  );
  return { editor, property, updates };
}

test('pending selection is dirty immediately and save waits for its update', async () => {
  const options = deferred();
  let persisted = false;
  const { editor, property } = state({
    async persistChanges() {
      expect(property.value).toBe('New');
      persisted = true;
    },
  });
  const key = {};
  editor.pendingChanges.register(key, {
    async commit() {
      await options.promise;
      await flow(editor.onPropertyUpdated.bind(editor))(property, 'New');
      editor.pendingChanges.remove(key);
    },
    cancel() {},
  });
  expect(editor.isDirty).toBe(true);
  const saved = flow(editor.save.bind(editor))();
  await Promise.resolve();
  expect(persisted).toBe(false);
  options.resolve();
  await saved;
  expect(persisted).toBe(true);
  expect(editor.isDirty).toBe(false);
});

test('discard cancels a pending selection and waits for dropdown requests before closing', async () => {
  const session = new EditorChanges();
  const response = deferred();
  let cancelled = false;
  let committed = false;
  const load = session.load(async () => {
    await response.promise;
  });
  session.register(
    {},
    {
      async commit() {
        await load;
        if (!cancelled) committed = true;
      },
      cancel() {
        cancelled = true;
      },
    },
  );
  const flush = session.flush();
  let closed = false;
  const close = session.discard().then(() => {
    closed = true;
  });
  await Promise.resolve();
  expect(cancelled).toBe(true);
  expect(closed).toBe(false);
  response.resolve();
  await Promise.all([flush, close]);
  expect(committed).toBe(false);
  expect(session.isDirty).toBe(false);
});

test('dependent dropdown waits for unsent values and their server update', async () => {
  const updated = deferred();
  let optionsRequested = false;
  const { editor, property } = state({
    async updateProperties() {
      await updated.promise;
      return { isDirty: true, propertyUpdates: [{ ...metadata('New'), propertyName: 'Choice' }] };
    },
  });
  editor.setUnsentValue(property, 'New');
  const options = editor.pendingChanges.load(async () => {
    optionsRequested = true;
  });
  await Promise.resolve();
  expect(optionsRequested).toBe(false);
  updated.resolve();
  await options;
  expect(optionsRequested).toBe(true);
  expect(property.value).toBe('New');
});

test('dependent dropdown first commits selections from other controls', async () => {
  const session = new EditorChanges();
  const key = {};
  const order: string[] = [];
  session.register(key, {
    async commit() {
      order.push('selection');
      await session.runUpdate(async () => {
        order.push('update');
      });
      session.remove(key);
    },
    cancel() {},
  });
  await session.load(async () => {
    order.push('options');
  }, {});
  expect(order).toEqual(['selection', 'update', 'options']);
});

test('property updates are serialised and remain dirty while a request is running', async () => {
  const first = deferred();
  const order: number[] = [];
  const session = new EditorChanges();
  const one = session.runUpdate(async () => {
    order.push(1);
    await first.promise;
  });
  const two = session.runUpdate(async () => {
    order.push(2);
  });
  expect(session.isDirty).toBe(true);
  await Promise.resolve();
  await Promise.resolve();
  expect(order).toEqual([1]);
  first.resolve();
  await Promise.all([one, two]);
  expect(order).toEqual([1, 2]);
  expect(session.isDirty).toBe(false);
});

test('selected metadata updates never replace the loaded option list', () => {
  const property = new EditorProperty(metadata());
  property.dropDownValues = [
    { name: 'Old', value: 'Old' },
    { name: 'New', value: 'New' },
  ];
  const options = property.dropDownValues;
  property.update({ ...metadata('New'), propertyName: 'Choice' });
  expect(property.selectedOption.name).toBe('New');
  expect(property.dropDownValues).toBe(options);
  expect(property.dropDownValues.length).toBe(2);
});

test('XSLT rule set survives selecting the same target and clears on a different target', () => {
  const editor = new XsltEditorState('tab', { origamId: 'xslt' }, [], false, {}, {});
  editor.setTargetStructure('target');
  editor.ruleSetId = 'rule';
  editor.ruleSets = [{ name: 'Rule', schemaItemId: 'rule' }];
  editor.setTargetStructure('target');
  expect(editor.ruleSetId).toBe('rule');
  expect(editor.ruleSets.length).toBe(1);
  editor.setTargetStructure('other');
  expect(editor.ruleSetId).toBe(undefined);
  expect(editor.ruleSets.length).toBe(0);
});

test('rule set loading observes the completed target update and preserves a same-target selection', async () => {
  const structure = new EditorProperty({ ...metadata('target'), name: 'Structure' });
  const editor = new XsltEditorState(
    'tab',
    { origamId: 'xslt' },
    [structure],
    false,
    {
      async updateProperties(_id: string, changes: { value: string }[]) {
        return {
          isDirty: true,
          propertyUpdates: [{ ...metadata(changes[0].value), propertyName: 'Structure' }],
        };
      },
      async getDropDownValues(request: { schemaItemId: string }) {
        expect(request.schemaItemId).toBe('other');
        return { values: [], error: null };
      },
    },
    {},
  );
  editor.ruleSetId = 'rule';
  await flow(editor.onPropertyUpdated.bind(editor))(structure, 'target');
  expect(editor.ruleSetId).toBe('rule');
  const updated = flow(editor.onPropertyUpdated.bind(editor))(structure, 'other');
  await editor.pendingChanges.load(() => flow(editor.updateRuleSets.bind(editor))());
  await updated;
  expect(editor.ruleSetId).toBe(undefined);
});

test('new local input stays visible while older property requests finish', async () => {
  const first = deferred();
  const second = deferred();
  const firstStarted = deferred();
  const secondStarted = deferred();
  let count = 0;
  const { editor, property } = state({
    async updateProperties(_id: string, changes: { value: string }[]) {
      const value = changes[0].value;
      if (++count === 1) {
        firstStarted.resolve();
        await first.promise;
      } else {
        secondStarted.resolve();
        await second.promise;
      }
      return { isDirty: true, propertyUpdates: [{ ...metadata(value), propertyName: 'Choice' }] };
    },
  });
  const one = flow(editor.onPropertyUpdated.bind(editor))(property, 'A');
  await firstStarted.promise;
  const two = flow(editor.onPropertyUpdated.bind(editor))(property, 'AB');
  expect(property.value).toBe('AB');
  first.resolve();
  await secondStarted.promise;
  expect(property.value).toBe('AB');
  second.resolve();
  await Promise.all([one, two]);
  expect(property.value).toBe('AB');
});

test('toolbox typing remains visible while top-property updates are queued', async () => {
  const { ToolboxState } = load('components/editors/designerEditor/common/ToolboxState.tsx');
  const first = deferred(),
    second = deferred(),
    started = deferred(),
    nextStarted = deferred();
  let requests = 0;
  const toolbox = new ToolboxState(
    [],
    'Old',
    '',
    '',
    'screen',
    () =>
      function* () {
        const name = toolbox.name;
        if (++requests === 1) {
          started.resolve();
          yield first.promise;
        } else {
          nextStarted.resolve();
          yield second.promise;
        }
        toolbox.name = name;
        return [];
      },
  );
  toolbox.pendingChanges = new EditorChanges();
  const one = flow(toolbox.nameChanged('A'))();
  await started.promise;
  const two = flow(toolbox.nameChanged('AB'))();
  expect(toolbox.name).toBe('AB');
  first.resolve();
  await nextStarted.promise;
  expect(toolbox.name).toBe('AB');
  second.resolve();
  await Promise.all([one, two]);
  expect(toolbox.name).toBe('AB');
});
