import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import clsx from 'clsx';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Columns3,
  Pin,
  PinOff,
} from 'lucide-react';
import { usePersistentState } from '../../hooks/usePersistentState';
import { toTsv, parseTsv } from '../../lib/csv';
import { Button } from '../ui/Button';

export interface GridColumn<T> {
  key: string;
  header: string;
  width: number;
  minWidth?: number;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  editable?: boolean;
  hideable?: boolean;
  defaultHidden?: boolean;
  defaultPinned?: boolean;
  editor?: 'text' | 'number' | 'date' | 'select';
  options?: { value: string; label: string }[];
  /** Raw value used for sorting, copying and showing in the formula bar. */
  value: (row: T) => string | number;
  /** Value loaded into the editor when it differs from `value` (e.g. a select id). */
  editValue?: (row: T) => string | number;
  /** Custom cell renderer (display only). */
  render?: (row: T) => ReactNode;
  /** Header tooltip / description */
  hint?: string;
}

interface SortState {
  key: string;
  dir: 'asc' | 'desc';
}

interface FocusState {
  rowId: string;
  colKey: string;
}

interface EditingState extends FocusState {
  draft: string;
  original: string;
}

export interface DataGridProps<T> {
  rows: T[];
  columns: GridColumn<T>[];
  getRowId: (row: T) => string;
  selected: string[];
  onSelectedChange: (ids: string[]) => void;
  onEdit?: (rowId: string, columnKey: string, rawValue: string) => void | Promise<void>;
  onRowOpen?: (rowId: string) => void;
  toolbar?: ReactNode;
  emptyState?: ReactNode;
  storageKey?: string;
  initialSort?: SortState | null;
  rowClassName?: (row: T) => string | undefined;
  /** Extra content rendered under the grid (e.g. totals). */
  footer?: ReactNode;
  /** Show an Excel-like formula bar with the active cell reference and value. */
  formulaBar?: boolean;
  testId?: string;
}

const PAGE_SIZES = [25, 50, 100, 250];

export function DataGrid<T>({
  rows,
  columns,
  getRowId,
  selected,
  onSelectedChange,
  onEdit,
  onRowOpen,
  toolbar,
  emptyState,
  storageKey = 'grid',
  initialSort = null,
  rowClassName,
  footer,
  formulaBar = false,
  testId,
}: DataGridProps<T>) {
  const [sort, setSort] = usePersistentState<SortState | null>(`hishab:${storageKey}:sort`, initialSort);
  const [hidden, setHidden] = usePersistentState<string[]>(`hishab:${storageKey}:hidden`, []);
  const [pinned, setPinned] = usePersistentState<string[]>(`hishab:${storageKey}:pinned`, []);
  const [widths, setWidths] = usePersistentState<Record<string, number>>(
    `hishab:${storageKey}:widths`,
    {},
  );
  const [pageSize, setPageSize] = usePersistentState<number>(`hishab:${storageKey}:pageSize`, 50);
  const [page, setPage] = useState(1);
  const [focus, setFocus] = useState<FocusState | null>(null);
  const [editing, setEditing] = useState<EditingState | null>(null);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const tableRef = useRef<HTMLTableElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const columnsMenuRef = useRef<HTMLDivElement>(null);
  const lastClickedIndex = useRef<number | null>(null);

  /* ---------------- column layout ---------------- */

  const isHidden = useCallback(
    (column: GridColumn<T>) => column.hideable !== false && hidden.includes(column.key),
    [hidden],
  );

  const orderedColumns = useMemo(() => {
    const visible = columns.filter((column) => !isHidden(column));
    const pinnedCols = visible.filter((column) => pinned.includes(column.key));
    const rest = visible.filter((column) => !pinned.includes(column.key));
    return [...pinnedCols, ...rest];
  }, [columns, isHidden, pinned]);

  useEffect(() => {
    if (!columnsOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!columnsMenuRef.current?.contains(event.target as Node)) setColumnsOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [columnsOpen]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const columnWidth = (column: GridColumn<T>) => widths[column.key] ?? column.width;

  const pinnedOffsets = useMemo(() => {
    const offsets: Record<string, number> = {};
    let offset = 0;
    for (const column of orderedColumns) {
      if (!pinned.includes(column.key)) continue;
      offsets[column.key] = offset;
      offset += columnWidth(column);
    }
    return offsets;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderedColumns, pinned, widths]);

  const pinnedWidth = useMemo(
    () =>
      orderedColumns
        .filter((column) => pinned.includes(column.key))
        .reduce((total, column) => total + columnWidth(column), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orderedColumns, pinned, widths],
  );

  /* ---------------- sorting & paging ---------------- */

  const sortedRows = useMemo(() => {
    if (!sort) return rows;
    const column = columns.find((candidate) => candidate.key === sort.key);
    if (!column) return rows;
    const factor = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const left = column.value(a);
      const right = column.value(b);
      if (typeof left === 'number' && typeof right === 'number') return (left - right) * factor;
      return (
        String(left ?? '').localeCompare(String(right ?? ''), undefined, {
          numeric: true,
          sensitivity: 'base',
        }) * factor
      );
    });
  }, [rows, sort, columns]);

  const effectivePageSize = pageSize === 0 ? sortedRows.length || 1 : pageSize;
  const pageCount = Math.max(1, Math.ceil(sortedRows.length / effectivePageSize));
  const safePage = Math.min(page, pageCount);
  const pageRows = useMemo(
    () => sortedRows.slice((safePage - 1) * effectivePageSize, safePage * effectivePageSize),
    [sortedRows, safePage, effectivePageSize],
  );

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  /* ---------------- selection ---------------- */

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const allVisibleSelected =
    pageRows.length > 0 && pageRows.every((row) => selectedSet.has(getRowId(row)));

  const toggleRow = (rowId: string, index: number, shiftKey: boolean) => {
    const ids = pageRows.map(getRowId);
    if (shiftKey && lastClickedIndex.current !== null) {
      const [start, end] = [lastClickedIndex.current, index].sort((a, b) => a - b);
      const range = ids.slice(start, end + 1);
      const next = new Set(selected);
      range.forEach((id) => next.add(id));
      onSelectedChange([...next]);
    } else {
      const next = new Set(selected);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      onSelectedChange([...next]);
      lastClickedIndex.current = index;
    }
  };

  const toggleAllVisible = () => {
    if (allVisibleSelected) {
      const visibleIds = new Set(pageRows.map(getRowId));
      onSelectedChange(selected.filter((id) => !visibleIds.has(id)));
    } else {
      onSelectedChange([...new Set([...selected, ...pageRows.map(getRowId)])]);
    }
  };

  /* ---------------- column resize ---------------- */

  const startResize = (event: ReactMouseEvent, column: GridColumn<T>) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startWidth = columnWidth(column);
    const minWidth = column.minWidth ?? 72;
    const onMove = (moveEvent: MouseEvent) => {
      const next = Math.max(minWidth, Math.round(startWidth + moveEvent.clientX - startX));
      setWidths((previous) => ({ ...previous, [column.key]: next }));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
    };
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  /* ---------------- focus / editing ---------------- */

  const focusCell = (rowId: string, colKey: string) => {
    setFocus({ rowId, colKey });
    window.requestAnimationFrame(() => {
      tableRef.current
        ?.querySelector<HTMLElement>(`td[data-row="${rowId}"][data-col="${colKey}"]`)
        ?.focus();
    });
  };

  const startEditing = (row: T, column: GridColumn<T>, seed?: string) => {
    if (!onEdit || !column.editable) return;
    const rowId = getRowId(row);
    const raw = String((column.editValue ?? column.value)(row) ?? '');
    setFocus({ rowId, colKey: column.key });
    setEditing({ rowId, colKey: column.key, draft: seed ?? raw, original: raw });
  };

  const commitEditing = (move?: 'right' | 'down', override?: string) => {
    if (!editing) return;
    const { rowId, colKey, draft: currentDraft, original } = editing;
    const draft = override !== undefined ? override : currentDraft;
    setEditing(null);
    if (draft !== original && onEdit) {
      try {
        const result = onEdit(rowId, colKey, draft);
        if (result instanceof Promise) result.catch(() => undefined);
      } catch {
        // reported by the page-level handler
      }
    }
    if (move) moveFocus(rowId, colKey, move === 'right' ? [0, 1] : [1, 0]);
    else {
      window.requestAnimationFrame(() => {
        tableRef.current
          ?.querySelector<HTMLElement>(`td[data-row="${rowId}"][data-col="${colKey}"]`)
          ?.focus();
      });
    }
  };

  const moveFocus = (rowId: string, colKey: string, [dRow, dCol]: [number, number]) => {
    const rowIndex = pageRows.findIndex((row) => getRowId(row) === rowId);
    const colIndex = orderedColumns.findIndex((column) => column.key === colKey);
    if (rowIndex < 0 || colIndex < 0) return;
    let nextRow = rowIndex + dRow;
    let nextCol = colIndex + dCol;
    if (nextCol >= orderedColumns.length) {
      nextCol = 0;
      nextRow += 1;
    }
    if (nextCol < 0) {
      nextCol = orderedColumns.length - 1;
      nextRow -= 1;
    }
    if (nextRow < 0) nextRow = 0;
    if (nextRow >= pageRows.length) {
      if (safePage < pageCount) {
        setPage(safePage + 1);
        setFocus(null);
      }
      return;
    }
    focusCell(getRowId(pageRows[nextRow]), orderedColumns[nextCol].key);
  };

  const handleCellKeyDown = (
    event: ReactKeyboardEvent<HTMLTableCellElement>,
    row: T,
    column: GridColumn<T>,
  ) => {
    if (editing) return;
    const rowId = getRowId(row);
    const printable = event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey;
    if (printable && column.editable && onEdit) {
      event.preventDefault();
      // A select opens its list; a typed letter must never become its value.
      startEditing(row, column, column.editor === 'select' ? undefined : event.key);
      return;
    }
    switch (event.key) {
      case 'ArrowUp':
        event.preventDefault();
        moveFocus(rowId, column.key, [-1, 0]);
        break;
      case 'ArrowDown':
        event.preventDefault();
        moveFocus(rowId, column.key, [1, 0]);
        break;
      case 'ArrowLeft':
        if (event.altKey) moveFocus(rowId, column.key, [0, -1]);
        break;
      case 'ArrowRight':
        if (event.altKey) moveFocus(rowId, column.key, [0, 1]);
        break;
      case 'Tab':
        event.preventDefault();
        moveFocus(rowId, column.key, [0, event.shiftKey ? -1 : 1]);
        break;
      case 'Enter':
        event.preventDefault();
        if (column.editable && onEdit) startEditing(row, column);
        else if (onRowOpen) onRowOpen(rowId);
        break;
      case 'F2':
        event.preventDefault();
        startEditing(row, column);
        break;
      case ' ':
        if (event.shiftKey) {
          event.preventDefault();
          const index = pageRows.findIndex((candidate) => getRowId(candidate) === rowId);
          toggleRow(rowId, index, true);
        }
        break;
      case 'Escape':
        setFocus(null);
        break;
      default:
        break;
    }
  };

  /* ---------------- copy & paste ---------------- */

  const copyRows = async (rowsToCopy: T[], includeHeader: boolean) => {
    const data: (string | number)[][] = [];
    if (includeHeader) data.push(orderedColumns.map((column) => column.header));
    for (const row of rowsToCopy) {
      data.push(orderedColumns.map((column) => column.value(row)));
    }
    const text = toTsv(data);
    try {
      await navigator.clipboard.writeText(text);
      setNotice(`${rowsToCopy.length} row${rowsToCopy.length === 1 ? '' : 's'} copied`);
    } catch {
      setNotice('Clipboard blocked by the browser');
    }
  };

  const handleCopy = (event: ClipboardEvent<HTMLDivElement>) => {
    if (editing) return;
    const hasRows = selected.length > 0;
    if (!focus && !hasRows) return;
    event.preventDefault();
    if (hasRows) {
      const copiedRows = sortedRows.filter((row) => selectedSet.has(getRowId(row)));
      void copyRows(copiedRows, true);
      return;
    }
    if (focus) {
      const row = sortedRows.find((candidate) => getRowId(candidate) === focus.rowId);
      const column = orderedColumns.find((candidate) => candidate.key === focus.colKey);
      if (!row || !column) return;
      void navigator.clipboard
        .writeText(String(column.value(row) ?? ''))
        .then(() => setNotice('Cell copied'))
        .catch(() => setNotice('Clipboard blocked by the browser'));
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (editing || !focus || !onEdit) return;
    const text = event.clipboardData.getData('text/plain');
    if (!text) return;
    const matrix = parseTsv(text);
    if (matrix.length === 1 && matrix[0].length === 1) return; // normal single-value paste

    const startRow = pageRows.findIndex((row) => getRowId(row) === focus.rowId);
    const startCol = orderedColumns.findIndex((column) => column.key === focus.colKey);
    if (startRow < 0 || startCol < 0) return;
    event.preventDefault();

    let applied = 0;
    matrix.forEach((values, rowOffset) => {
      const targetRow = pageRows[startRow + rowOffset];
      if (!targetRow) return;
      values.forEach((raw, colOffset) => {
        const column = orderedColumns[startCol + colOffset];
        if (!column || !column.editable) return;
        const rowId = getRowId(targetRow);
        try {
          const result = onEdit(rowId, column.key, raw);
          if (result instanceof Promise) result.catch(() => undefined);
          applied += 1;
        } catch {
          // page-level handler reports the error
        }
      });
    });
    setNotice(`Pasted ${applied} cell${applied === 1 ? '' : 's'}`);
  };

  /* ---------------- toolbar ---------------- */

  const hiddenCount = columns.filter((column) => isHidden(column)).length;

  const toolbarNode = (
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-2.5 py-2">
      <div className="flex min-w-0 flex-1 basis-full flex-wrap items-center gap-2 sm:basis-0">
        {toolbar}
      </div>
      <div className="flex w-full items-center justify-end gap-1.5 sm:w-auto">
        {notice ? (
          <span className="hidden text-xs text-muted sm:inline" role="status">
            {notice}
          </span>
        ) : null}
        <div className="relative" ref={columnsMenuRef}>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setColumnsOpen((open) => !open)}
            aria-expanded={columnsOpen}
            aria-haspopup="true"
          >
            <Columns3 className="size-3.5" aria-hidden />
            Columns
            {hiddenCount > 0 ? (
              <span className="rounded bg-neutral-100 px-1 text-[10px] text-muted">{hiddenCount} hidden</span>
            ) : null}
          </Button>
          {columnsOpen ? (
            <div className="absolute right-0 z-40 mt-1.5 w-60 rounded-lg border border-line bg-surface p-1.5 pop-shadow">
              <p className="px-2 pb-1 pt-1 text-[11px] font-medium uppercase tracking-wide text-muted">
                Show columns
              </p>
              <div className="max-h-72 overflow-y-auto">
                {columns.map((column) => {
                  const hideable = column.hideable !== false;
                  const isPinned = pinned.includes(column.key);
                  return (
                    <div
                      key={column.key}
                      className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-neutral-50"
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-[13px] text-ink-soft">
                        <input
                          type="checkbox"
                          className="size-3.5 accent-[#c96442]"
                          checked={!isHidden(column)}
                          disabled={!hideable}
                          onChange={(event) => {
                            if (event.target.checked) {
                              setHidden((previous) =>
                                previous.filter((key) => key !== column.key),
                              );
                            } else {
                              setHidden((previous) =>
                                previous.includes(column.key) ? previous : [...previous, column.key],
                              );
                            }
                          }}
                        />
                        <span className="truncate">{column.header}</span>
                      </label>
                      <button
                        type="button"
                        title={isPinned ? 'Unpin column' : 'Pin column to the left'}
                        aria-label={isPinned ? `Unpin ${column.header}` : `Pin ${column.header}`}
                        onClick={() =>
                          setPinned((previous) =>
                            previous.includes(column.key)
                              ? previous.filter((key) => key !== column.key)
                              : [...previous, column.key],
                          )
                        }
                        className={clsx(
                          'rounded p-1',
                          isPinned ? 'text-brand hover:bg-brand-soft' : 'text-neutral-400 hover:bg-neutral-100',
                        )}
                      >
                        {isPinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
                      </button>
                    </div>
                  );
                })}
              </div>
              {hiddenCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setHidden([])}
                  className="mt-1 w-full rounded-md border-t border-line px-2 py-1.5 text-left text-xs text-brand hover:bg-brand-soft"
                >
                  Show all columns
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        <select
          aria-label="Rows per page"
          value={pageSize}
          onChange={(event) => {
            setPageSize(Number(event.target.value));
            setPage(1);
          }}
          className="h-8 rounded-lg border border-line bg-surface px-1.5 text-xs text-ink-soft"
        >
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size} rows
            </option>
          ))}
          <option value={0}>All rows</option>
        </select>
      </div>
    </div>
  );

  /* ---------------- render ---------------- */

  const focusedCell = useMemo(() => {
    if (!focus) return null;
    const rowIndex = pageRows.findIndex((row) => getRowId(row) === focus.rowId);
    const colIndex = orderedColumns.findIndex((column) => column.key === focus.colKey);
    if (rowIndex < 0 || colIndex < 0) return null;
    const column = orderedColumns[colIndex];
    const activeEdit =
      editing && editing.rowId === focus.rowId && editing.colKey === focus.colKey ? editing : null;
    const raw = activeEdit ? activeEdit.draft : String(column.value(pageRows[rowIndex]) ?? '');
    return {
      ref: `${columnLetter(colIndex)}${(safePage - 1) * effectivePageSize + rowIndex + 2}`,
      value: raw,
    };
  }, [focus, editing, pageRows, orderedColumns, safePage, effectivePageSize, getRowId]);

  return (
    <div
      className="overflow-hidden rounded-xl border border-line bg-surface card-shadow"
      data-testid={testId}
    >
      {toolbarNode}
      {formulaBar ? (
        <div className="flex items-stretch border-b border-line bg-surface text-[12.5px]">
          <span
            className="grid h-9 w-11 shrink-0 place-items-center border-r border-line bg-neutral-50 font-display text-[12px] font-semibold italic text-muted select-none"
            aria-hidden
          >
            fx
          </span>
          <span
            className="num grid h-9 w-[72px] shrink-0 place-items-center border-r border-line bg-neutral-50/60 px-2 text-[11.5px] font-semibold text-ink-soft"
            aria-label="Active cell"
          >
            {focusedCell?.ref ?? '—'}
          </span>
          <span className="min-w-0 flex-1 truncate px-3 py-2 text-ink-soft" aria-label="Cell value">
            {focusedCell ? (
              focusedCell.value || <span className="text-neutral-400">Empty cell</span>
            ) : (
              <span className="text-muted">Tap a cell, then type to edit.</span>
            )}
          </span>
        </div>
      ) : null}
      <div
        ref={scrollRef}
        className="relative max-h-[calc(100vh-330px)] min-h-[220px] overflow-auto"
        onCopy={handleCopy}
        onPaste={handlePaste}
        tabIndex={-1}
      >
        <table
          ref={tableRef}
          style={{
            width: 40 + orderedColumns.reduce((total, column) => total + columnWidth(column), 0),
            minWidth: '100%',
          }}
          className="table-fixed border-separate border-spacing-0 text-[13px]"
        >
          <colgroup>
            <col style={{ width: 40 }} />
            {orderedColumns.map((column) => (
              <col key={column.key} style={{ width: columnWidth(column) }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-30">
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-40 h-9 border-b border-r border-line bg-neutral-50 px-2 text-left"
              >
                <input
                  type="checkbox"
                  aria-label="Select all rows on this page"
                  checked={allVisibleSelected}
                  onChange={toggleAllVisible}
                  className="size-3.5 accent-[#c96442]"
                />
              </th>
              {orderedColumns.map((column) => {
                const isPinned = pinned.includes(column.key);
                const sortable = column.sortable !== false;
                const activeSort = sort?.key === column.key;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    style={
                      isPinned
                        ? { left: pinnedOffsets[column.key] + 40, width: columnWidth(column) }
                        : { width: columnWidth(column) }
                    }
                    className={clsx(
                      'group relative h-9 border-b border-r border-line bg-neutral-50 px-2 text-left align-middle',
                      'text-[11px] font-semibold uppercase tracking-[0.03em] text-muted',
                      isPinned && 'sticky z-40',
                    )}
                    title={column.hint}
                  >
                    <div className="flex items-center gap-1">
                      {sortable ? (
                        <button
                          type="button"
                          onClick={() =>
                            setSort((previous) =>
                              previous?.key === column.key
                                ? previous.dir === 'asc'
                                  ? { key: column.key, dir: 'desc' }
                                  : null
                                : { key: column.key, dir: 'asc' },
                            )
                          }
                          className={clsx(
                            'flex min-w-0 flex-1 items-center gap-1 text-left uppercase tracking-[0.03em] hover:text-ink-soft',
                            activeSort && 'text-ink',
                            column.align === 'right' && 'justify-end',
                            column.align === 'center' && 'justify-center',
                          )}
                          aria-label={`Sort by ${column.header}`}
                        >
                          <span className="truncate">{column.header}</span>
                          {activeSort ? (
                            sort?.dir === 'asc' ? (
                              <ArrowUp className="size-3 shrink-0" aria-hidden />
                            ) : (
                              <ArrowDown className="size-3 shrink-0" aria-hidden />
                            )
                          ) : (
                            <ChevronsUpDown className="size-3 shrink-0 opacity-0 group-hover:opacity-60" aria-hidden />
                          )}
                        </button>
                      ) : (
                        <span className="truncate">{column.header}</span>
                      )}
                    </div>
                    <span
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={`Resize ${column.header}`}
                      onMouseDown={(event) => startResize(event, column)}
                      onDoubleClick={() => setWidths((previous) => ({ ...previous, [column.key]: column.width }))}
                      className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize select-none hover:bg-brand/30"
                    />
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row, index) => {
              const rowId = getRowId(row);
              const isSelected = selectedSet.has(rowId);
              return (
                <tr
                  key={rowId}
                  className={clsx(
                    'group',
                    isSelected ? 'bg-brand-soft/60' : index % 2 === 1 ? 'bg-surface-2' : 'bg-surface',
                    rowClassName?.(row),
                  )}
                >
                  <td
                    className={clsx(
                      'sticky left-0 z-20 h-9 border-b border-r border-line px-2 align-middle',
                      isSelected ? 'bg-brand-soft/60' : 'bg-surface group-hover:bg-neutral-50',
                    )}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Select row ${index + 1}`}
                      checked={isSelected}
                      onChange={() => toggleRow(rowId, index, false)}
                      onClick={(event) => {
                        if (event.shiftKey) {
                          event.preventDefault();
                          toggleRow(rowId, index, true);
                        }
                      }}
                      className="size-3.5 accent-[#c96442]"
                    />
                  </td>
                  {orderedColumns.map((column) => {
                    const isPinned = pinned.includes(column.key);
                    const isFocused = focus?.rowId === rowId && focus?.colKey === column.key;
                    const isEditing = editing?.rowId === rowId && editing?.colKey === column.key;
                    const alignClass =
                      column.align === 'right'
                        ? 'text-right'
                        : column.align === 'center'
                          ? 'text-center'
                          : 'text-left';
                    return (
                      <td
                        key={column.key}
                        data-row={rowId}
                        data-col={column.key}
                        tabIndex={isFocused ? 0 : -1}
                        onFocus={() => setFocus({ rowId, colKey: column.key })}
                        onDoubleClick={() => {
                          if (column.editable && onEdit) startEditing(row, column);
                          else onRowOpen?.(rowId);
                        }}
                        onKeyDown={(event) => handleCellKeyDown(event, row, column)}
                        style={
                          isPinned
                            ? { left: pinnedOffsets[column.key] + 40, width: columnWidth(column) }
                            : { width: columnWidth(column) }
                        }
                        className={clsx(
                          'grid-cell h-9 overflow-hidden border-b border-r border-line px-2 align-middle',
                          alignClass,
                          isPinned && 'sticky z-20',
                          isPinned && (isSelected ? 'bg-brand-soft/60' : 'bg-surface group-hover:bg-neutral-50'),
                          column.editable && 'cursor-cell',
                          isFocused && 'relative z-10 bg-surface shadow-[inset_0_0_0_2px_var(--color-brand)]',
                        )}
                      >
                        {isEditing ? (
                          <CellEditor
                            column={column}
                            value={editing.draft}
                            onChange={(value) =>
                              setEditing((previous) => (previous ? { ...previous, draft: value } : previous))
                            }
                            onCommit={(move, override) => commitEditing(move, override)}
                            onCancel={() => {
                              setEditing(null);
                              window.requestAnimationFrame(() => {
                                tableRef.current
                                  ?.querySelector<HTMLElement>(
                                    `td[data-row="${rowId}"][data-col="${column.key}"]`,
                                  )
                                  ?.focus();
                              });
                            }}
                          />
                        ) : (
                          <span className="block truncate">
                            {column.render ? column.render(row) : String(column.value(row) ?? '')}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        {pageRows.length === 0 ? <div>{emptyState}</div> : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface px-3 py-2 text-xs text-muted">
        <div className="flex items-center gap-3">
          <span>
            {sortedRows.length === 0
              ? 'No rows'
              : `${(safePage - 1) * effectivePageSize + 1}–${Math.min(
                  safePage * effectivePageSize,
                  sortedRows.length,
                )} of ${sortedRows.length}`}
          </span>
          {selected.length > 0 ? (
            <span className="text-brand">{selected.length} selected</span>
          ) : (
            <span className="hidden items-center gap-1 sm:flex">
              <kbd className="rounded border border-line bg-neutral-50 px-1 font-sans text-[10px]">⇧</kbd>
              click to select a range ·{' '}
              <kbd className="rounded border border-line bg-neutral-50 px-1 font-sans text-[10px]">Ctrl</kbd>+
              <kbd className="rounded border border-line bg-neutral-50 px-1 font-sans text-[10px]">C</kbd>{' '}
              copy
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Previous page"
            disabled={safePage <= 1}
            onClick={() => setPage(safePage - 1)}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <span className="num px-1">
            Page {safePage} / {pageCount}
          </span>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Next page"
            disabled={safePage >= pageCount}
            onClick={() => setPage(safePage + 1)}
          >
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
      </div>
      {footer}
      {pinnedWidth > 0 ? <span className="sr-only">Columns are pinned to the left.</span> : null}
    </div>
  );
}

function columnLetter(index: number): string {
  let n = index + 1;
  let label = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

function CellEditor<T>({
  column,
  value,
  onChange,
  onCommit,
  onCancel,
}: {
  column: GridColumn<T>;
  value: string;
  onChange: (value: string) => void;
  onCommit: (move?: 'right' | 'down', override?: string) => void;
  onCancel: () => void;
}) {
  // Guards against a second save from the blur that follows Enter, Tab or a
  // select choice (the editor is unmounting, so blur is not a real cancel).
  const done = useRef(false);

  if (column.editor === 'select') {
    return (
      <select
        autoFocus
        value={value}
        onChange={(event) => {
          done.current = true;
          onChange(event.target.value);
          onCommit(undefined, event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            done.current = true;
            onCancel();
          }
        }}
        onBlur={() => {
          if (!done.current) onCommit();
        }}
        className="h-7 w-full rounded border border-brand bg-surface px-1 text-[13px]"
      >
        <option value="">—</option>
        {(column.options ?? []).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }

  return (
    <input
      autoFocus
      type={column.editor === 'number' ? 'number' : column.editor === 'date' ? 'date' : 'text'}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onBlur={() => {
        if (!done.current) onCommit();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          done.current = true;
          onCommit();
        } else if (event.key === 'Tab') {
          event.preventDefault();
          done.current = true;
          onCommit(event.shiftKey ? undefined : 'right');
        } else if (event.key === 'Escape') {
          event.preventDefault();
          done.current = true;
          onCancel();
        }
      }}
      onFocus={(event) => {
        if (column.editor === 'number') event.currentTarget.select();
      }}
      className={clsx(
        'h-7 w-full rounded border border-brand bg-surface px-1 text-[13px] outline-none',
        column.align === 'right' && 'text-right',
      )}
    />
  );
}
