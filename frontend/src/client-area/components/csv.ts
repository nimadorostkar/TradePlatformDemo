import type { Column } from './DataTable';

/**
 * CSV for spreadsheets. A cell starting with = + - @ (or a tab / CR) is
 * prefixed with ' so a spreadsheet does not evaluate it as a formula.
 */
export function toCsv<T>(columns: readonly Column<T>[], rows: readonly T[]): string {
  const exported = columns.filter((c) => c.csv);
  const escape = (value: string | number) => {
    let text = String(value);
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [exported.map((c) => escape(c.header)).join(',')];
  for (const row of rows) lines.push(exported.map((c) => escape(c.csv!(row))).join(','));
  return lines.join('\r\n') + '\r\n';
}

export function downloadCsv<T>(name: string, columns: readonly Column<T>[], rows: readonly T[]) {
  const blob = new Blob(['\uFEFF', toCsv(columns, rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
