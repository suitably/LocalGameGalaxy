/**
 * Waits until chained promises are done, for tests [ID: LIB-TESTING-FLUSH-ASYNC]
 *
 * A timer runs only once the microtask queue is empty, so no time has to be guessed. It does not
 * wait for work outside that queue (WebCrypto, network, timers): use `vi.waitFor` there. Needs real
 * timers.
 */
export const flushAsync = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
