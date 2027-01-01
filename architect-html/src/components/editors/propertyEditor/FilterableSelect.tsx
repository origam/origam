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
import { IDropDownValue } from '@api/IArchitectApi';
import S from '@editors/propertyEditor/SinglePropertyEditor.module.scss';
import { observer } from 'mobx-react-lite';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { VscChevronDown } from 'react-icons/vsc';

interface FilterableSelectProps {
  options: IDropDownValue[];
  error?: string | null;
  selectedValue: any;
  disabled?: boolean;
  className?: string;
  dataTestId?: string;
  autoFocus?: boolean;
  allowCustomValue?: boolean;
  deferCommit?: boolean;
  onOpen?: () => void | Promise<void>;
  onChange: (value: any) => void;
}

const VIRTUAL_OVERSCAN = 5;
const DEFAULT_ITEM_HEIGHT = 26;

export const FilterableSelect = observer((props: FilterableSelectProps) => {
  const {
    options,
    error: suppliedError,
    selectedValue,
    disabled,
    className,
    dataTestId,
    autoFocus,
    allowCustomValue,
    deferCommit,
    onChange,
    onOpen,
  } = props;

  const [loadError, setLoadError] = useState<string | null>(null);
  const error = loadError ?? suppliedError;

  const selectedOption = useMemo(
    () => options.find(option => String(option.value) === String(selectedValue)),
    [options, selectedValue],
  );
  const selectedLabel =
    selectedOption?.name ?? (allowCustomValue ? String(selectedValue ?? '') : '');

  const [draftOption, setDraftOption] = useState<IDropDownValue | null>(null);
  const draftOptionRef = useRef<IDropDownValue | null>(null);
  const shownValue = draftOption ? draftOption.value : selectedValue;
  const shownLabel = draftOption ? draftOption.name : selectedLabel;

  const [open, setOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [pendingSelection, setPendingSelection] = useState<{
    filter: string | null;
    highlight: number;
    useHighlightedOption: boolean;
  } | null>(null);
  const loadSequence = useRef(0);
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
  const committedRef = useRef(false);
  const navigatedRef = useRef(false);

  useEffect(() => {
    if (autoFocus && inputRef.current && document.activeElement !== inputRef.current) {
      inputRef.current.focus();
    }
  }, [autoFocus]);

  useEffect(
    () => () => {
      loadSequence.current++;
    },
    [],
  );

  const filteredOptions = useMemo(() => {
    if (isLoading) return [];
    if (filter == null || filter === '') return options;
    const lowerCaseFilter = filter.toLowerCase();
    return options.filter(option => option.name.toLowerCase().includes(lowerCaseFilter));
  }, [options, filter, isLoading]);

  const commit = useCallback(
    (value: any, options?: { keepFocus?: boolean }) => {
      committedRef.current = true;
      setPendingSelection(null);
      draftOptionRef.current = null;
      setDraftOption(null);
      if (!deferCommit || String(value) !== String(selectedValue)) {
        onChange(value);
      }
      setOpen(false);
      setFilter(null);
      if (!options?.keepFocus) {
        inputRef.current?.blur();
      }
    },
    [onChange, deferCommit, selectedValue],
  );

  // Tab may move focus before the options arrive. Commit against the fresh response
  // without moving focus back to this input.
  useEffect(() => {
    if (!pendingSelection || isLoading) return;
    setPendingSelection(null);
    if (error) return;
    if (allowCustomValue && !pendingSelection.useHighlightedOption) {
      commit(pendingSelection.filter ?? selectedValue, { keepFocus: true });
      return;
    }
    const matches = options.filter(option =>
      option.name.toLowerCase().includes((pendingSelection.filter ?? '').toLowerCase()),
    );
    const option = matches[pendingSelection.highlight];
    if (option) commit(option.value, { keepFocus: true });
  }, [pendingSelection, isLoading, options, error, commit, allowCustomValue, selectedValue]);

  const finishEditing = useCallback(() => {
    if (!committedRef.current) {
      if (open && (filter != null || navigatedRef.current)) {
        if (isLoading) {
          committedRef.current = true;
          setPendingSelection({ filter, highlight, useHighlightedOption: navigatedRef.current });
        } else if (allowCustomValue && !navigatedRef.current) {
          commit(filter ?? selectedValue, { keepFocus: true });
        } else if (filteredOptions[highlight]) {
          commit(filteredOptions[highlight].value, { keepFocus: true });
        }
      } else if (draftOptionRef.current) {
        commit(draftOptionRef.current.value, { keepFocus: true });
      }
    }
    setOpen(false);
    setFilter(null);
  }, [
    open,
    allowCustomValue,
    filter,
    isLoading,
    highlight,
    filteredOptions,
    commit,
    selectedValue,
  ]);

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
            options.findIndex(option => String(option.value) === String(shownValue)),
          )
        : 0,
    );
  }, [open, isLoading, options, shownValue, filter]);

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
    if (isLoading) {
      setOpen(true);
      return;
    }
    setPendingSelection(null);
    if (!open) {
      const sequence = ++loadSequence.current;
      setLoadError(null);
      setIsLoading(!!onOpen);
      const loadOptions = async () => onOpen?.();
      loadOptions()
        .catch((cause: unknown) => {
          if (sequence !== loadSequence.current) return;
          committedRef.current = true;
          setPendingSelection(null);
          if (cause instanceof DOMException && cause.name === 'AbortError') {
            setOpen(false);
            setFilter(null);
          } else {
            setLoadError(cause instanceof Error ? cause.message : String(cause));
          }
        })
        .finally(() => {
          if (sequence === loadSequence.current) setIsLoading(false);
        });
    }
    setOpen(true);
    committedRef.current = false;
    navigatedRef.current = false;
    highlightSourceRef.current = 'keyboard';
    setHighlight(
      Math.max(
        0,
        filteredOptions.findIndex(option => String(option.value) === String(shownValue)),
      ),
    );
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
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
      if (!open) openDropdown();
      else {
        highlightSourceRef.current = 'keyboard';
        setHighlight(current => Math.max(0, current - 1));
      }
      navigatedRef.current = true;
    } else if (event.key === 'Enter') {
      if (!open && draftOptionRef.current) {
        event.preventDefault();
        finishEditing();
      } else if (open && isLoading) {
        event.preventDefault();
        finishEditing();
      } else if (allowCustomValue && (!navigatedRef.current || !filteredOptions[highlight])) {
        event.preventDefault();
        commit(filter ?? selectedValue, { keepFocus: true });
      } else if (open && filteredOptions[highlight]) {
        event.preventDefault();
        commit(filteredOptions[highlight].value, { keepFocus: true });
      }
    } else if (event.key === 'Escape') {
      if (open || draftOptionRef.current) {
        event.stopPropagation();
        event.nativeEvent.stopImmediatePropagation();
      }
      committedRef.current = true;
      navigatedRef.current = false;
      draftOptionRef.current = null;
      setDraftOption(null);
      setPendingSelection(null);
      setOpen(false);
      setFilter(null);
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
        value={filter ?? shownLabel}
        title={filter ?? shownLabel}
        onChange={event => {
          draftOptionRef.current = null;
          setDraftOption(null);
          setPendingSelection(null);
          if (!open) openDropdown();
          committedRef.current = false;
          navigatedRef.current = false;
          setFilter(event.target.value);
          setOpen(true);
          highlightSourceRef.current = 'keyboard';
          setHighlight(0);
        }}
        onKeyDown={onKeyDown}
        onFocus={() => setPendingSelection(null)}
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
            setOpen(false);
            setFilter(null);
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
                    (String(option.value) === String(shownValue)
                      ? ' ' + S.dropdownItemSelected
                      : '')
                  }
                  onMouseDown={event => {
                    event.preventDefault();
                    if (deferCommit) {
                      committedRef.current = false;
                      draftOptionRef.current = option;
                      setDraftOption(option);
                      setFilter(null);
                      setOpen(false);
                    } else {
                      commit(option.value, { keepFocus: true });
                    }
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
