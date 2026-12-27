/**
 * True for a plain keyed value: an object that is neither null nor an array. The guard for parsers
 * of stored and received data.
 */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
