interface Cell {
  value: string;
  /** Where the cell is written in the text, quotes included. */
  start: number;
  end: number;
}

/** Rows of a CSV text (RFC 4180: quoted fields may hold commas, line breaks and `""`). */
function readCells(text: string): Cell[][] {
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/y;
  field.lastIndex = text.startsWith('\uFEFF') ? 1 : 0;
  while (field.lastIndex < text.length) {
    const start = field.lastIndex;
    const match = field.exec(text);
    if (!match) throw new Error(`Broken CSV at character ${start}`);
    const end = field.lastIndex - match[3].length;
    row.push({ value: match[1]?.replaceAll('""', '"') ?? match[2], start, end });
    if (match[3] === ',' && field.lastIndex < text.length) continue;
    if (match[3] === ',') row.push({ value: '', start: text.length, end: text.length });
    rows.push(row);
    row = [];
  }
  return rows.filter((cells) => cells.some(({ value }) => value.trim()));
}

export const parseCsv = (text: string): string[][] =>
  readCells(text).map((row) => row.map(({ value }) => value));

type CsvRecord = Record<string, string>;

const toRecord = (header: readonly string[], row: readonly string[]): CsvRecord =>
  Object.fromEntries(header.map((name, i) => [name.trim(), (row[i] ?? '').trim()]));

/** The rows below the header line, each by column name. */
export function csvRecords(text: string): CsvRecord[] {
  const [header = [], ...rows] = parseCsv(text);
  return rows.map((row) => toRecord(header, row));
}

const quoted = (value: string) =>
  /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

/**
 * Rewrites only the cells `change` names for a row, by column. Every other character stays as it
 * is: line ends, quotes, order of the columns.
 */
export function editCsv(text: string, change: (record: CsvRecord) => CsvRecord | null): string {
  const [header = [], ...rows] = readCells(text);
  const names = header.map(({ value }) => value.trim());
  const edits = rows.flatMap((row) => {
    const values = row.map(({ value }) => value);
    return Object.entries(change(toRecord(names, values)) ?? {}).flatMap(([name, value]) => {
      const cell = row[names.indexOf(name)];
      return cell ? [{ ...cell, value }] : [];
    });
  });
  return edits
    .sort((a, b) => b.start - a.start)
    .reduce(
      (now, { start, end, value }) => now.slice(0, start) + quoted(value) + now.slice(end),
      text,
    );
}
