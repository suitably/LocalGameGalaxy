import { useState } from 'react';

/**
 * The value, or the last one there was once it is gone: a dialog keeps its text while it fades out.
 * Pass a primitive or an object from state; one built on every render would never settle.
 */
export function useLastShown<T>(value: T | null | undefined): T | null {
  const [last, setLast] = useState<T | null>(value ?? null);
  if (value == null) return last;
  if (value !== last) setLast(() => value);
  return value;
}
