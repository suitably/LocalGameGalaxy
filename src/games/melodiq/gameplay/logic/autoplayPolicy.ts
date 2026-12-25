/** Whether `play()` failed because the browser wants a tap or key press on the page first. */
export function isAutoplayBlocked(error: unknown): boolean {
  return (error as { name?: unknown } | null | undefined)?.name === 'NotAllowedError';
}
