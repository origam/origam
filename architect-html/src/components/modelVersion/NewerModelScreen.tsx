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
import Logo from '@components/logo/Logo';
import S from '@components/modelVersion/NewerModelScreen.module.scss';

export const NewerModelScreen = () => {
  return (
    <div className={S.root} data-test-id="newer-model-screen">
      <Logo />
      <h1 className={S.title}>{T('The model cannot be opened', 'model_newer_title')}</h1>
      <p className={S.message}>
        {T(
          'The model was saved by a newer version of the Architect. Open it in a newer version of the HTML Architect.',
          'model_newer_message',
        )}
      </p>
    </div>
  );
};
