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

import { expect, test } from '@support/fixtures';
import fs from 'node:fs';
import path from 'node:path';
import {
  createTemporaryDirectory,
  isApiRequest,
  removeTemporaryDirectory,
  startArchitectServer,
  type ArchitectServer,
} from '@support/architectServer';
import { modelDirectory } from '@support/resetBackend';

const TRANSFORMATION_FILE = 'Api/Transformation/Api/ApiMasterDetailTest.origam';
const CURRENT_VERSION = 'Origam.Schema.EntityModel.XslTransformation/6.0.1';
const OLDER_VERSION = 'Origam.Schema.EntityModel.XslTransformation/6.0.0';
const NAME_ATTRIBUTE = 'asi:name="ApiMasterDetailTest"';

function copyModel(rewriteTransformation: (content: string) => string): string {
  const modelCopy = createTemporaryDirectory('origam-model-');
  fs.cpSync(modelDirectory, modelCopy, { recursive: true });
  const transformationPath = path.join(modelCopy, TRANSFORMATION_FILE);
  fs.writeFileSync(
    transformationPath,
    rewriteTransformation(fs.readFileSync(transformationPath, 'utf8')),
  );
  return modelCopy;
}

function makeOtherTransformationsOlder(modelCopy: string): string[] {
  const transformationFiles = fs
    .readdirSync(modelCopy, { recursive: true, encoding: 'utf8' })
    .filter(file => file.endsWith('.origam'))
    .map(file => path.join(modelCopy, file))
    .filter(file => fs.readFileSync(file, 'utf8').includes(CURRENT_VERSION));
  for (const file of transformationFiles) {
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(CURRENT_VERSION, OLDER_VERSION));
  }
  return transformationFiles;
}

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('Model saved by an older version (real backend)', () => {
  let modelCopy: string;
  let server: ArchitectServer;

  test.beforeAll(async () => {
    test.setTimeout(300_000);
    modelCopy = copyModel(content =>
      content
        .replace(CURRENT_VERSION, OLDER_VERSION)
        .replace(NAME_ATTRIBUTE, `${NAME_ATTRIBUTE} xt:engineType="0"`),
    );
    server = await startArchitectServer(modelCopy);
  });

  test.afterAll(async () => {
    await server?.stop();
    removeTemporaryDirectory(modelCopy);
  });

  test('is upgraded at startup and a notification says so', async ({ page }) => {
    const transformation = fs.readFileSync(path.join(modelCopy, TRANSFORMATION_FILE), 'utf8');
    expect(transformation).toContain(CURRENT_VERSION);
    expect(transformation).not.toContain('engineType');

    await server.routePage(page);
    await page.goto('/');

    await expect(
      page.getByRole('status').filter({ hasText: 'The model was upgraded' }),
    ).toContainText('Changed files: 1');
  });
});

const NEWER_MODELS = [
  {
    name: 'a newer class version',
    persistedClass: 'Origam.Schema.EntityModel.XslTransformation/99.0.0',
    newerModelDetails: {
      className: 'Origam.Schema.EntityModel.XslTransformation',
      modelVersion: '99.0.0',
      supportedVersion: '6.0.1',
    },
    classMessage:
      'In the model, the class Origam.Schema.EntityModel.XslTransformation has version 99.0.0; this HTML Architect supports version 6.0.1.',
  },
  {
    name: 'a class this version does not know',
    persistedClass: 'Origam.Schema.EntityModel.NewerTransformation/1.0.0',
    newerModelDetails: {
      className: 'Origam.Schema.EntityModel.NewerTransformation',
      modelVersion: '1.0.0',
      supportedVersion: null,
    },
    classMessage:
      'The model uses the class Origam.Schema.EntityModel.NewerTransformation, which this HTML Architect does not know.',
  },
];

for (const newerModel of NEWER_MODELS) {
  test.describe(`Model with ${newerModel.name} (real backend)`, () => {
    let modelCopy: string;
    let olderFiles: string[];
    let server: ArchitectServer;

    test.beforeAll(async () => {
      test.setTimeout(300_000);
      modelCopy = copyModel(content => content.replace(CURRENT_VERSION, newerModel.persistedClass));
      olderFiles = makeOtherTransformationsOlder(modelCopy);
      server = await startArchitectServer(modelCopy);
    });

    test.afterAll(async () => {
      await server?.stop();
      removeTemporaryDirectory(modelCopy);
    });

    test('the server refuses requests and the frontend says why', async ({ page }) => {
      const status = await (await server.request.get('/ModelVersion/GetStatus')).json();
      expect(status).toEqual({
        upgradedFileCount: 0,
        isNewerThanArchitect: true,
        architectVersion: expect.stringMatching(/^\d+\.\d+\.\d+\.\d+$/),
        newerModelDetails: {
          ...newerModel.newerModelDetails,
          filePath: path.normalize(TRANSFORMATION_FILE),
        },
      });
      const versionMessage = `This HTML Architect is version ${status.architectVersion},`;
      const transformationFileName = path.basename(TRANSFORMATION_FILE);

      const packagesResponse = await server.request.get('/Package/GetAll');
      expect(packagesResponse.status()).toBe(503);
      const refusal = await packagesResponse.json();
      expect(refusal.message).toContain(versionMessage);
      expect(refusal.message).toContain(newerModel.classMessage);
      expect(refusal.message).toContain(transformationFileName);
      const agentResponse = await server.request.post('/agent/architect', { data: {} });
      expect(agentResponse.status()).toBe(503);
      expect(fs.readFileSync(path.join(modelCopy, TRANSFORMATION_FILE), 'utf8')).toContain(
        newerModel.persistedClass,
      );
      expect(olderFiles.length).toBeGreaterThan(10);
      for (const olderFile of olderFiles) {
        expect(fs.readFileSync(olderFile, 'utf8')).toContain(OLDER_VERSION);
      }

      const apiRequests: string[] = [];
      page.on('request', request => {
        const requestUrl = new URL(request.url());
        if (isApiRequest(requestUrl)) {
          apiRequests.push(requestUrl.pathname);
        }
      });
      await server.routePage(page);
      await page.goto('/');

      await expect(page.getByTestId('newer-model-screen')).toContainText(versionMessage);
      await expect(page.getByTestId('newer-model-details')).toContainText(newerModel.classMessage);
      await expect(page.getByTestId('newer-model-details')).toContainText(transformationFileName);
      expect(apiRequests).toEqual(['/ModelVersion/GetStatus']);
    });
  });
}
