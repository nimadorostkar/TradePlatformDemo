import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';
import type { Column } from './DataTable';

interface Row {
  id: number;
  note: string;
  amount: number;
}

const columns: Column<Row>[] = [
  { key: 'id', header: 'ID', cell: (r) => r.id, csv: (r) => r.id },
  { key: 'note', header: 'Note', cell: (r) => r.note, csv: (r) => r.note },
  { key: 'amount', header: 'Amount', cell: (r) => r.amount, csv: (r) => r.amount },
  { key: 'shown-only', header: 'Shown only', cell: () => 'x' },
];

describe('toCsv', () => {
  it('writes a header and one line per row, only for exported columns', () => {
    expect(toCsv(columns, [{ id: 1, note: 'first', amount: -5 }])).toBe(
      'ID,Note,Amount\r\n1,first,-5\r\n',
    );
  });

  it('quotes commas, quotes and newlines', () => {
    expect(toCsv(columns, [{ id: 2, note: 'a, "b"\nc', amount: 1 }])).toContain(
      '2,"a, ""b""\nc",1',
    );
  });

  it('defuses text a spreadsheet would run as a formula', () => {
    const csv = toCsv(columns, [{ id: 3, note: '=HYPERLINK("http://x")', amount: 1 }]);
    expect(csv).toContain(`3,"'=HYPERLINK(""http://x"")",1`);
    expect(toCsv(columns, [{ id: 4, note: '@SUM(A1)', amount: 1 }])).toContain("4,'@SUM(A1),1");
  });
});
