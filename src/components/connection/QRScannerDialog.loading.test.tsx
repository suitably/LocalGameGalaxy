// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QRScannerDialog } from './QRScannerDialog';

// When the scanner library is loaded, and what the dialog shows until then (#2594). The library is
// a stand-in; the camera itself is in QRScannerDialog.test.tsx.

const library = vi.hoisted(() => ({
  loads: 0,
  /** Whether a load waits for `arrive` or `fail`; off at first, so that a static import fails the test. */
  waits: false,
  start: vi.fn(async () => {}),
  arrive: () => {},
  fail: () => {},
}));

const html5Qrcode = vi.hoisted(() => async () => {
  library.loads++;
  if (library.waits) {
    await new Promise<void>((resolve, reject) => {
      library.arrive = resolve;
      library.fail = () => reject(new TypeError('Failed to fetch dynamically imported module'));
    });
  }
  return {
    Html5QrcodeScannerState: { NOT_STARTED: 1 },
    Html5Qrcode: class {
      start = library.start;
      getState = () => 1;
    },
  };
});
vi.mock('html5-qrcode', html5Qrcode);

let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const show = (open: boolean) =>
  act(async () =>
    root.render(<QRScannerDialog open={open} onClose={vi.fn()} onScan={vi.fn()} title="Scan" />),
  );
const until = (check: () => void) =>
  vi.waitFor(async () => {
    await act(async () => {});
    check();
  });
const text = () => document.body.textContent;
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === label);

// One test: a module is loaded once per file, so the steps build on each other.
it('loads the library when it opens, shows the dialog meanwhile and tries again after a failure', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await show(false);
  expect(library.loads).toBe(0);

  library.waits = true;
  await show(true);
  expect(text()).toContain('Scan');
  expect(text()).toContain('qrScanner.starting');
  await until(() => expect(library.loads).toBe(1));

  library.fail();
  await until(() => expect(text()).toContain('qrScanner.notLoaded'));
  expect(library.start).not.toHaveBeenCalled();

  // Chromium asks for a file again that did not arrive; Vitest keeps the failure, so forget it here.
  vi.resetModules();
  vi.doMock('html5-qrcode', html5Qrcode);
  await act(async () => button('common.retry')!.click());
  expect(text()).toContain('qrScanner.starting');
  await until(() => expect(library.loads).toBe(2));
  library.arrive();
  await until(() => expect(library.start).toHaveBeenCalledTimes(1));
  await until(() => expect(text()).not.toContain('qrScanner.starting'));
  expect(text()).not.toContain('qrScanner.notLoaded');
});
