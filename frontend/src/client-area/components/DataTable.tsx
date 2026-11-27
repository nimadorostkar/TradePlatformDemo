import { useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { Button, ErrorState, Input, LoadingState } from '@/components/ui/primitives';
import { Card } from './ui';
import { errorMessage, errorReference } from './format';
import { downloadCsv } from './csv';
import { t } from '../i18n';

/**
 * The client area's table: filter, sort, pagination, CSV export, and the
 * loading / error / empty states every list needs (blueprint p55). Rows stay
 * in the caller's order until a column is sorted.
 */

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Makes the column sortable. */
  sortValue?: (row: T) => string | number;
  /** The value written to CSV; omitted columns are not exported. */
  csv?: (row: T) => string | number;
  align?: 'start' | 'end';
  className?: string;
  /** Exported to CSV but not shown (a currency code beside a formatted amount). */
  hidden?: boolean;
}

type Direction = 'asc' | 'desc';

export interface DataTableProps<T> {
  rows: readonly T[] | undefined;
  columns: readonly Column<T>[];
  rowKey: (row: T) => string;
  /** Enables the filter box: the text a row is matched on. */
  searchText?: (row: T) => string;
  isLoading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  loadingLabel?: string;
  errorTitle?: string;
  emptyText: string;
  /** Enables CSV export under this file name (without extension). */
  exportName?: string;
  pageSize?: number;
  initialSort?: { key: string; direction: Direction };
  /** Extra controls beside the filter box. */
  toolbar?: ReactNode;
  caption?: string;
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  searchText,
  isLoading,
  error,
  onRetry,
  loadingLabel = 'Loading…',
  errorTitle = 'Could not load this list',
  emptyText,
  exportName,
  pageSize = 25,
  initialSort,
  toolbar,
  caption,
}: DataTableProps<T>) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState(initialSort ?? null);
  const [page, setPage] = useState(0);
  const shown = useMemo(() => columns.filter((c) => !c.hidden), [columns]);

  const filtered = useMemo(() => {
    const all = rows ?? [];
    const needle = query.trim().toLowerCase();
    if (!needle || !searchText) return all;
    return all.filter((row) => searchText(row).toLowerCase().includes(needle));
  }, [rows, query, searchText]);

  const sorted = useMemo(() => {
    if (!sort) return filtered;
    const column = columns.find((c) => c.key === sort.key);
    if (!column?.sortValue) return filtered;
    const value = column.sortValue;
    const factor = sort.direction === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const x = value(a);
      const y = value(b);
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * factor;
      return String(x).localeCompare(String(y)) * factor;
    });
  }, [filtered, sort, columns]);

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = sorted.slice(current * pageSize, (current + 1) * pageSize);

  const toggleSort = (key: string) => {
    setPage(0);
    setSort((s) =>
      s?.key === key
        ? { key, direction: s.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: 'desc' },
    );
  };

  const showToolbar = Boolean(searchText || exportName || toolbar);

  return (
    <div>
      {showToolbar && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {searchText && (
            <Input
              type="search"
              aria-label={t('Filter')}
              placeholder={t('Filter…')}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
              }}
              className="h-9 w-full text-sm sm:w-64"
            />
          )}
          {toolbar}
          {exportName && (
            <Button
              size="md"
              className="ms-auto"
              disabled={sorted.length === 0}
              onClick={() => downloadCsv(exportName, columns, sorted)}
            >
              <Download className="h-4 w-4" aria-hidden />
              {t('Export CSV')}
            </Button>
          )}
        </div>
      )}

      {isLoading && <LoadingState label={t(loadingLabel)} />}
      {!isLoading && error ? (
        <ErrorState
          title={t(errorTitle)}
          description={errorMessage(error)}
          reference={errorReference(error)}
          onRetry={onRetry}
        />
      ) : null}
      {!isLoading && !error && rows && sorted.length === 0 && (
        <Card className="p-8 text-center text-sm text-text-secondary">
          {query ? t('Nothing matches the filter.') : t(emptyText)}
        </Card>
      )}

      {!error && sorted.length > 0 && (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            {caption && <caption className="sr-only">{t(caption)}</caption>}
            <thead className="text-start text-xs text-text-secondary">
              <tr className="border-b border-[var(--border-default)]">
                {shown.map((column) => {
                  const active = sort?.key === column.key;
                  const ariaSort = active
                    ? sort.direction === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : undefined;
                  return (
                    <th
                      key={column.key}
                      scope="col"
                      aria-sort={column.sortValue ? (ariaSort ?? 'none') : undefined}
                      className={cn(
                        'px-4 py-3 font-medium',
                        column.align === 'end' ? 'text-end' : 'text-start',
                      )}
                    >
                      {column.sortValue ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(column.key)}
                          className={cn(
                            'inline-flex items-center gap-1 rounded hover:text-text-primary',
                            active && 'text-text-primary',
                          )}
                        >
                          {t(column.header)}
                          {active ? (
                            sort.direction === 'asc' ? (
                              <ArrowUp className="h-3 w-3" aria-hidden />
                            ) : (
                              <ArrowDown className="h-3 w-3" aria-hidden />
                            )
                          ) : (
                            <ArrowUpDown className="h-3 w-3 opacity-50" aria-hidden />
                          )}
                        </button>
                      ) : (
                        t(column.header)
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr
                  key={rowKey(row)}
                  className="border-b border-[var(--border-default)] last:border-0"
                >
                  {shown.map((column) => (
                    <td
                      key={column.key}
                      className={cn(
                        'px-4 py-2.5',
                        column.align === 'end' ? 'text-end tabular-nums' : 'text-start',
                        column.className,
                      )}
                    >
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {!error && pages > 1 && (
        <nav
          aria-label={t('Pages')}
          className="mt-3 flex items-center justify-end gap-2 text-xs text-text-secondary"
        >
          <span className="tabular-nums">
            {t('{from}–{to} of {total}', {
              from: current * pageSize + 1,
              to: Math.min((current + 1) * pageSize, sorted.length),
              total: sorted.length,
            })}
          </span>
          <Button
            size="sm"
            aria-label={t('Previous page')}
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />
          </Button>
          <Button
            size="sm"
            aria-label={t('Next page')}
            disabled={current >= pages - 1}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden />
          </Button>
        </nav>
      )}
    </div>
  );
}
