const isArray = (v: unknown): v is unknown[] => Array.isArray(v);

/** Guard for the stored claim list; entries are filtered with `onlyStrings` by the reader. */
export const isClaimList = isArray;

export const onlyStrings = (list: readonly unknown[]): string[] =>
  list.filter((x): x is string => typeof x === 'string');
