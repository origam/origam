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

import { T } from '@/main';
import { IModelVersionStatus } from '@api/IArchitectApi';
import Logo from '@components/logo/Logo';
import S from '@components/modelVersion/NewerModelScreen.module.scss';

interface NewerModelScreenProps {
  status: IModelVersionStatus;
}

export const NewerModelScreen = (props: NewerModelScreenProps) => {
  const newerModelDetails = props.status.newerModelDetails;
  return (
    <div className={S.root} data-test-id="newer-model-screen">
      <Logo />
      <h1 className={S.title}>{T('The model cannot be opened', 'model_newer_title')}</h1>
      <p className={S.message}>
        {T(
          'This HTML Architect is version {0}, and the model was saved by a newer version. Open the model in a newer version of the HTML Architect.',
          'model_newer_message',
          props.status.architectVersion,
        )}
      </p>
      {newerModelDetails && (
        <p className={S.details} data-test-id="newer-model-details">
          {newerModelDetails.supportedVersion
            ? T(
                'In the model, the class {0} has version {1}; this HTML Architect supports version {2}.',
                'model_newer_class',
                newerModelDetails.className,
                newerModelDetails.modelVersion,
                newerModelDetails.supportedVersion,
              )
            : T(
                'The model uses the class {0}, which this HTML Architect does not know.',
                'model_unknown_class',
                newerModelDetails.className,
              )}
          <br />
          {T('File: {0}', 'model_newer_file', newerModelDetails.filePath)}
        </p>
      )}
    </div>
  );
};
