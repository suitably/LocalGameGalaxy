/** The text of a file with its byte order mark, which `text()` of a file or response drops. */
export const decodeText = (bytes: ArrayBuffer): string =>
  new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);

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

export type CsvRecord = Record<string, string>;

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

/** Removes the rows `isGone` names, each with its line end. Every other character stays as it is. */
export function removeCsvRows(text: string, isGone: (record: CsvRecord) => boolean): string {
  const [header = [], ...rows] = readCells(text);
  const names = header.map(({ value }) => value.trim());
  return rows
    .filter((row) =>
      isGone(
        toRecord(
          names,
          row.map(({ value }) => value),
        ),
      ),
    )
    .reverse()
    .reduce((now, row) => {
      const { start } = row[0];
      const { end } = row.at(-1)!;
      const after = /^\r?\n/.exec(now.slice(end))?.[0].length;
      if (after !== undefined) return now.slice(0, start) + now.slice(end + after);
      // The last row of a file that does not end with a line end.
      return now.slice(0, start).replace(/\r?\n$/, '');
    }, text);
}

/** A row for `header`, with `values` by column; columns without a value stay empty. */
const csvRow = (header: readonly string[], values: CsvRecord): string =>
  header.map((name) => quoted(values[name] ?? '')).join(',');

/** A new file with only the header line. */
export const emptyCsv = (header: readonly string[]): string => `${header.join(',')}\n`;

/** A new file with a row for each of `rows`. */
export const toCsv = (header: readonly string[], rows: readonly CsvRecord[]): string =>
  [emptyCsv(header), ...rows.map((row) => `${csvRow(header, row)}\n`)].join('');

/** Adds a row below the last one, in the column order and with the line ends of the file. */
export function appendCsvRow(text: string, values: CsvRecord): string {
  const rows = readCells(text);
  const header = rows[0].map(({ value }) => value.trim());
  const end = rows.at(-1)!.at(-1)!.end;
  const newline = text.includes('\r\n') ? '\r\n' : '\n';
  return text.slice(0, end) + newline + csvRow(header, values) + text.slice(end);
}
