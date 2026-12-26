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
import { EditorChangesContext } from '@components/editorTabView/EditorChanges';
import { IDropDownOptions, IDropDownValue } from '@api/IArchitectApi';
import S from '@editors/propertyEditor/SinglePropertyEditor.module.scss';
import { observer } from 'mobx-react-lite';
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { VscChevronDown } from 'react-icons/vsc';

interface FilterableSelectProps {
  options: IDropDownValue[];
  editScope?: string;
  error?: string | null;
  selectedValue: any;
  selectedOption?: IDropDownValue | null;
  disabled?: boolean;
  className?: string;
  dataTestId?: string;
  autoFocus?: boolean;
  allowCustomValue?: boolean;
  preferMatchingOption?: boolean;
  onOpen?: () => void | Promise<IDropDownOptions | void>;
  onChange: (value: any) => void | Promise<unknown>;
}

const VIRTUAL_OVERSCAN = 5;
const DEFAULT_ITEM_HEIGHT = 26;

export const FilterableSelect = observer((props: FilterableSelectProps) => {
  const {
    options: providedOptions,
    error: providedError,
    selectedValue,
    disabled,
    className,
    dataTestId,
    autoFocus,
    allowCustomValue,
    onChange,
    onOpen,
    preferMatchingOption,
  } = props;
  const pendingChanges = useContext(EditorChangesContext);
  const [open, setOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const loadSequence = useRef(0);
  const [loadedOptions, setLoadedOptions] = useState<{
    sequence: number;
    scope?: string;
    result: IDropDownOptions;
  } | null>(null);
  const loaded =
    open &&
    loadedOptions?.sequence === loadSequence.current &&
    loadedOptions.scope === props.editScope
      ? loadedOptions.result
      : null;
  const options = loaded?.values ?? providedOptions;
  const error = loaded ? loaded.error : providedError;

  const selectedOption = useMemo(
    () => options.find(option => String(option.value) === String(selectedValue)),
    [options, selectedValue],
  );
  const [lastSelectedOption, setLastSelectedOption] = useState(selectedOption);
  useEffect(() => {
    if (selectedOption) setLastSelectedOption(selectedOption);
  }, [selectedOption]);
  const displayedOption =
    selectedOption ??
    (String(props.selectedOption?.value) === String(selectedValue)
      ? props.selectedOption
      : undefined) ??
    (String(lastSelectedOption?.value) === String(selectedValue) ? lastSelectedOption : undefined);
  const selectedLabel =
    displayedOption?.name ?? (allowCustomValue ? String(selectedValue ?? '') : '');

  const draft = useRef<{
    text?: string;
    value?: any;
    highlighted: number;
    work?: Promise<void>;
    cancelled: boolean;
    scope?: string;
    load: Promise<IDropDownOptions> | null;
    reload: (() => Promise<IDropDownOptions>) | null;
    settings: {
      options: IDropDownValue[];
      error: string | null | undefined;
      onChange: FilterableSelectProps['onChange'];
      allowCustomValue?: boolean;
      preferMatchingOption?: boolean;
    };
  } | null>(null);
  const loading = useRef<Promise<IDropDownOptions> | null>(null);
  const reload = useRef<(() => Promise<IDropDownOptions>) | null>(null);
  const current = useRef({ options, error, onChange, allowCustomValue, preferMatchingOption });
  current.current = { options, error, onChange, allowCustomValue, preferMatchingOption };
  const [filter, setFilter] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [itemHeight, setItemHeight] = useState(DEFAULT_ITEM_HEIGHT);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
    openUp: boolean;
  } | null>(null);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const highlightSourceRef = useRef<'keyboard' | 'mouse'>('keyboard');
  const isScrollingRef = useRef(false);
  const scrollEndTimeoutRef = useRef<number | null>(null);
  const navigatedRef = useRef(false);

  useEffect(() => {
    if (autoFocus && inputRef.current && document.activeElement !== inputRef.current) {
      inputRef.current.focus();
    }
  }, [autoFocus]);

  const filteredOptions = useMemo(() => {
    if (isLoading) return [];
    const availableOptions =
      error && displayedOption && !selectedOption ? [displayedOption, ...options] : options;
    if (filter == null || filter === '') return availableOptions;
    const lowerCaseFilter = filter.toLowerCase();
    return availableOptions.filter(option => option.name.toLowerCase().includes(lowerCaseFilter));
  }, [options, filter, isLoading, error, displayedOption, selectedOption]);

  const cancelEdit = useCallback(
    (edit: NonNullable<typeof draft.current>) => {
      edit.cancelled = true;
      pendingChanges?.remove(edit);
      if (draft.current === edit) {
        draft.current = null;
        setOpen(false);
        setFilter(null);
      }
    },
    [pendingChanges],
  );

  const cancel = () => {
    if (draft.current) cancelEdit(draft.current);
    setOpen(false);
    setFilter(null);
  };

  const commitDraft = useCallback(
    async (edit = draft.current) => {
      if (!edit || edit.cancelled) return;
      if (edit.work) return edit.work;
      edit.work = (async () => {
        let value = edit.value;
        if (edit.text !== undefined) {
          const settings = edit.settings;
          let result: IDropDownOptions = {
            values: settings.options,
            error: settings.error ?? null,
          };
          if ((!settings.allowCustomValue || settings.preferMatchingOption) && edit.load) {
            try {
              result = await edit.load;
            } catch (error) {
              if (edit.cancelled) return;
              try {
                if (!edit.reload) throw error;
                const request = pendingChanges
                  ? pendingChanges.load(edit.reload, edit)
                  : edit.reload();
                edit.load = request;
                result = await request;
              } catch (retryError) {
                if (!settings.allowCustomValue) throw retryError;
                result = { values: [], error: null };
              }
            }
          }
          if (edit.cancelled) return;
          const matches = result.error
            ? []
            : result.values.filter(option =>
                option.name.toLowerCase().includes(edit.text!.toLowerCase()),
              );
          if (settings.allowCustomValue && !settings.preferMatchingOption) {
            value = edit.text;
          } else if (matches[edit.highlighted]) {
            value = matches[edit.highlighted].value;
            if (draft.current === edit) setLastSelectedOption(matches[edit.highlighted]);
          } else if (settings.allowCustomValue) {
            value = edit.text;
          } else {
            cancelEdit(edit);
            return;
          }
        }
        if (edit.cancelled) return;
        await edit.settings.onChange(value);
        cancelEdit(edit);
      })();
      try {
        await edit.work;
      } finally {
        edit.work = undefined;
      }
    },
    [cancelEdit, pendingChanges],
  );

  const newEdit = (values: { text?: string; value?: any }) => {
    if (draft.current && draft.current.scope === props.editScope) cancelEdit(draft.current);
    const edit = {
      ...values,
      highlighted: 0,
      cancelled: false,
      scope: props.editScope,
      load: loading.current,
      reload: reload.current,
      settings: current.current,
    };
    draft.current = edit;
    pendingChanges?.register(edit, {
      commit: () => commitDraft(edit),
      cancel: () => cancelEdit(edit),
    });
  };

  const commit = (value: any) => {
    newEdit({ value });
    setOpen(false);
    setFilter(null);
    void commitDraft().catch(() => {});
  };

  const finishEditing = useCallback(() => {
    if (draft.current) draft.current.highlighted = highlight;
    setOpen(false);
    setFilter(null);
    void commitDraft().catch(() => {});
  }, [highlight, commitDraft]);

  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(target) &&
        listRef.current &&
        !listRef.current.contains(target)
      ) {
        finishEditing();
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open, finishEditing]);

  useLayoutEffect(() => {
    if (!open || !wrapperRef.current) return;
    const update = () => {
      if (!wrapperRef.current) return;
      const wrapperRect = wrapperRef.current.getBoundingClientRect();
      const margin = 2;
      const desired = 240;
      const spaceBelow = window.innerHeight - wrapperRect.bottom - margin;
      const spaceAbove = wrapperRect.top - margin;
      const openUp = spaceBelow < Math.min(desired, 160) && spaceAbove > spaceBelow;
      const maxHeight = Math.max(80, Math.min(desired, openUp ? spaceAbove : spaceBelow));
      if (openUp) {
        setMenuPos({
          bottom: window.innerHeight - wrapperRect.top + margin,
          left: wrapperRect.left,
          width: wrapperRect.width,
          maxHeight,
          openUp,
        });
      } else {
        setMenuPos({
          top: wrapperRect.bottom + margin,
          left: wrapperRect.left,
          width: wrapperRect.width,
          maxHeight,
          openUp,
        });
      }
    };
    update();
    const handleScroll = (event: Event) => {
      if (event.target === listRef.current) return;
      update();
    };
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', update);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      setScrollTop(0);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (scrollEndTimeoutRef.current != null) {
        window.clearTimeout(scrollEndTimeoutRef.current);
      }
    };
  }, []);

  useLayoutEffect(() => {
    if (!open || !listRef.current) return;
    const list = listRef.current;
    const probe = list.querySelector<HTMLElement>(`.${S.dropdownItem}`);
    if (probe) {
      const probeHeight = Math.round(probe.getBoundingClientRect().height);
      if (probeHeight > 0 && probeHeight !== itemHeight) {
        setItemHeight(probeHeight);
      }
    }
    setViewportHeight(list.clientHeight);
  }, [open, filteredOptions.length, itemHeight]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    if (highlightSourceRef.current === 'mouse') return;
    const list = listRef.current;
    const itemTop = highlight * itemHeight;
    const itemBottom = itemTop + itemHeight;
    if (itemTop < list.scrollTop) {
      list.scrollTop = itemTop;
    } else if (itemBottom > list.scrollTop + list.clientHeight) {
      list.scrollTop = itemBottom - list.clientHeight;
    }
  }, [highlight, open, itemHeight]);

  useEffect(() => {
    if (!open || isLoading) return;
    highlightSourceRef.current = 'keyboard';
    setHighlight(
      filter == null
        ? Math.max(
            0,
            options.findIndex(option => String(option.value) === String(selectedValue)),
          )
        : 0,
    );
  }, [open, isLoading, options, selectedValue, filter]);

  const totalCount = filteredOptions.length;
  const effectiveViewport = viewportHeight > 0 ? viewportHeight : (menuPos?.maxHeight ?? 240);
  const startIndex = Math.max(0, Math.floor(scrollTop / itemHeight) - VIRTUAL_OVERSCAN);
  const endIndex = Math.min(
    totalCount,
    Math.ceil((scrollTop + effectiveViewport) / itemHeight) + VIRTUAL_OVERSCAN,
  );
  const topSpacerHeight = startIndex * itemHeight;
  const bottomSpacerHeight = Math.max(0, (totalCount - endIndex) * itemHeight);
  const visibleOptions = filteredOptions.slice(startIndex, endIndex);

  const openDropdown = () => {
    if (disabled) return;
    if (draft.current?.scope === props.editScope) cancel();
    else draft.current = null;
    if (!open) {
      const sequence = ++loadSequence.current;
      const operation = async (): Promise<IDropDownOptions> => {
        const result = await onOpen?.();
        return result ?? { values: current.current.options, error: current.current.error ?? null };
      };
      reload.current = operation;
      const request = pendingChanges ? pendingChanges.load(operation) : operation();
      loading.current = request;
      setIsLoading(!!onOpen);
      void request
        .then(result => {
          if (onOpen && sequence === loadSequence.current)
            setLoadedOptions({ sequence, scope: props.editScope, result });
        })
        .catch(() => {})
        .finally(() => {
          if (sequence === loadSequence.current) setIsLoading(false);
        });
    }
    setOpen(true);
    navigatedRef.current = false;
    highlightSourceRef.current = 'keyboard';
    setHighlight(
      Math.max(
        0,
        filteredOptions.findIndex(option => String(option.value) === String(selectedValue)),
      ),
    );
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) openDropdown();
      else {
        highlightSourceRef.current = 'keyboard';
        setHighlight(current => Math.max(0, Math.min(filteredOptions.length - 1, current + 1)));
      }
      navigatedRef.current = true;
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      highlightSourceRef.current = 'keyboard';
      setHighlight(current => Math.max(0, current - 1));
      navigatedRef.current = true;
    } else if (event.key === 'Enter') {
      if (
        allowCustomValue &&
        !preferMatchingOption &&
        (!navigatedRef.current || !filteredOptions[highlight])
      ) {
        event.preventDefault();
        commit(filter ?? selectedValue);
      } else if (open && isLoading && filter != null) {
        event.preventDefault();
        finishEditing();
      } else if (open && filteredOptions[highlight]) {
        event.preventDefault();
        commit(filteredOptions[highlight].value);
      } else if (open && allowCustomValue && filter != null) {
        event.preventDefault();
        finishEditing();
      }
    } else if (event.key === 'Escape') {
      if (open) {
        event.stopPropagation();
        event.nativeEvent.stopImmediatePropagation();
      }
      cancel();
    } else if (event.key === 'Tab') {
      finishEditing();
    }
  };

  return (
    <div
      className={S.selectWrapper + (className ? ' ' + className : '')}
      data-test-id={dataTestId}
      ref={wrapperRef}
    >
      <input
        ref={inputRef}
        type="text"
        disabled={disabled}
        className={S.filterableInput}
        value={filter ?? selectedLabel}
        title={filter ?? selectedLabel}
        onChange={event => {
          if (!open) openDropdown();
          newEdit({ text: event.target.value });
          navigatedRef.current = false;
          setFilter(event.target.value);
          setOpen(true);
          highlightSourceRef.current = 'keyboard';
          setHighlight(0);
        }}
        onKeyDown={onKeyDown}
        onBlur={event => {
          const nextTarget = event.relatedTarget as Node | null;
          if (
            nextTarget &&
            (wrapperRef.current?.contains(nextTarget) || listRef.current?.contains(nextTarget))
          ) {
            return;
          }
          finishEditing();
        }}
      />
      <button
        type="button"
        className={S.selectButton}
        tabIndex={-1}
        disabled={disabled}
        aria-label={T('Show options', 'dropdown_show_options')}
        aria-expanded={open}
        data-test-id={dataTestId ? `${dataTestId}-toggle` : undefined}
        onMouseDown={event => event.preventDefault()}
        onClick={() => {
          inputRef.current?.focus();
          if (open) {
            cancel();
          } else {
            openDropdown();
          }
        }}
      >
        <VscChevronDown />
      </button>
      {open &&
        menuPos &&
        createPortal(
          <ul
            className={S.dropdownList}
            ref={listRef}
            onScroll={event => {
              setScrollTop((event.target as HTMLUListElement).scrollTop);
              isScrollingRef.current = true;
              if (scrollEndTimeoutRef.current != null) {
                window.clearTimeout(scrollEndTimeoutRef.current);
              }
              scrollEndTimeoutRef.current = window.setTimeout(() => {
                isScrollingRef.current = false;
              }, 150);
            }}
            style={{
              top: menuPos.top,
              bottom: menuPos.bottom,
              left: menuPos.left,
              width: menuPos.width,
              maxHeight: menuPos.maxHeight,
            }}
          >
            {isLoading && (
              <li className={S.dropdownEmpty}>{T('Loading...', 'tree_node_loading')}</li>
            )}
            {!isLoading && error && <li className={S.dropdownEmpty}>{error}</li>}
            {totalCount === 0 && !error && !isLoading && (
              <li className={S.dropdownEmpty}>No matches</li>
            )}
            {topSpacerHeight > 0 && (
              <li aria-hidden style={{ height: topSpacerHeight, padding: 0, cursor: 'default' }} />
            )}
            {visibleOptions.map((option, i) => {
              const index = startIndex + i;
              const optionLabel =
                option.name === '' ? T('(none)', 'property_lookup_no_value') : option.name;
              return (
                <li
                  key={String(option.value) + option.name}
                  className={
                    S.dropdownItem +
                    (index === highlight ? ' ' + S.dropdownItemHighlight : '') +
                    (String(option.value) === String(selectedValue)
                      ? ' ' + S.dropdownItemSelected
                      : '')
                  }
                  onMouseDown={event => {
                    event.preventDefault();
                    commit(option.value);
                  }}
                  onMouseEnter={() => {
                    if (isScrollingRef.current) return;
                    highlightSourceRef.current = 'mouse';
                    setHighlight(index);
                  }}
                  title={optionLabel}
                >
                  {optionLabel}
                </li>
              );
            })}
            {bottomSpacerHeight > 0 && (
              <li
                aria-hidden
                style={{ height: bottomSpacerHeight, padding: 0, cursor: 'default' }}
              />
            )}
          </ul>,
          document.body,
        )}
    </div>
  );
});
