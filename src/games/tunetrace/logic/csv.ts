/** Rows of a CSV text (RFC 4180: quoted fields may hold commas, line breaks and `""`). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/y;
  const source = text.replace(/^\uFEFF/, '');
  while (field.lastIndex < source.length) {
    const start = field.lastIndex;
    const match = field.exec(source);
    if (!match) throw new Error(`Broken CSV at character ${start}`);
    row.push(match[1]?.replaceAll('""', '"') ?? match[2]);
    if (match[3] === ',' && field.lastIndex < source.length) continue;
    if (match[3] === ',') row.push('');
    rows.push(row);
    row = [];
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim()));
}

/** The rows below the header line, each by column name. */
export function csvRecords(text: string): Array<Record<string, string>> {
  const [header = [], ...rows] = parseCsv(text);
  return rows.map((row) =>
    Object.fromEntries(header.map((name, i) => [name.trim(), (row[i] ?? '').trim()])),
  );
}
