import { createLogger } from './logger';

/** Logs failures of async code that nobody caught, with a scope to search for (#1521). */
export function logUnhandledRejections(): void {
  const log = createLogger('unhandled');
  window.addEventListener('unhandledrejection', (event) => {
    log.error('rejected promise:', event.reason);
  });
}
