#region license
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
#endregion

namespace Origam.Architect.Server.ReturnModels;

public class PropertyUpdate
{
    public string PropertyName { get; set; }

    // An edit can change which editor a property needs, so the type travels along.
    public string Type { get; set; }
    public object Value { get; set; }
    public bool ReadOnly { get; set; }
    public List<string> Errors { get; set; }
    public DropDownValue SelectedOption { get; set; }
    public bool AllowCustomValue { get; set; }
    public string DropDownError { get; set; }
}
