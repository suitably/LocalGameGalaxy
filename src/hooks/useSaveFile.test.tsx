// @vitest-environment happy-dom
/** #2558: in the Android app, where links cannot download, the file goes through `saveFile`. */
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mountForTests } from '../lib/testing/mountForTests';
import { NotifyContext } from './notifyContextCore';
import { useFileLink, useSaveTextFile } from './useSaveFile';

const app = vi.hoisted(() => ({ isNative: true, saveFile: vi.fn(), saveTextFile: vi.fn() }));
vi.mock('../lib/saveFile', () => ({
  lacksDownloads: () => app.isNative,
  saveFile: app.saveFile,
  saveTextFile: app.saveTextFile,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const show = mountForTests();
const notify = vi.fn();
const server = vi.fn();
const URL_OF_FILE = 'http://server/media?path=song.mp3';

function Link() {
  const { link, isLoading } = useFileLink(URL_OF_FILE, 'song.mp3');
  return <a {...link}>{isLoading ? 'loading' : 'ready'}</a>;
}
let saved: boolean | undefined;
function TextButton() {
  const save = useSaveTextFile();
  return <button onClick={async () => (saved = await save('a.txt', 'text', 'text/plain'))} />;
}
const mount = (element: React.ReactElement) =>
  show(<NotifyContext.Provider value={notify}>{element}</NotifyContext.Provider>);
const anchor = () => document.querySelector('a')!;
/** Whether the browser may follow the link. */
const tap = async () => {
  const click = new MouseEvent('click', { bubbles: true, cancelable: true });
  await act(async () => void anchor().dispatchEvent(click));
  return !click.defaultPrevented;
};

beforeEach(() => {
  vi.resetAllMocks();
  app.isNative = true;
  app.saveFile.mockResolvedValue(true);
  server.mockResolvedValue(new Response(new Uint8Array([0, 255, 7])));
  vi.stubGlobal('fetch', server);
});
afterEach(() => vi.unstubAllGlobals());

it('leaves the link to a browser', async () => {
  app.isNative = false;
  await mount(<Link />);
  // happy-dom would open it
  anchor().addEventListener('click', (e) => e.stopPropagation());
  anchor().removeAttribute('href');
  expect(await tap()).toBe(true);
  expect(server).not.toHaveBeenCalled();
  expect(app.saveFile).not.toHaveBeenCalled();
});

it('loads the file and saves it in the Android app', async () => {
  await mount(<Link />);
  expect(await tap()).toBe(false);
  await vi.waitFor(() => expect(app.saveFile).toHaveBeenCalledOnce());
  expect(server.mock.calls[0][0]).toBe(URL_OF_FILE);
  const [name, file] = app.saveFile.mock.calls[0];
  expect(name).toBe('song.mp3');
  expect([...new Uint8Array(await (file as Blob).arrayBuffer())]).toEqual([0, 255, 7]);
  expect(notify).not.toHaveBeenCalled();
});

it('asks the server once while it loads, and not at all for a page that was left', async () => {
  let answer = (_: Response) => {};
  server.mockReturnValue(new Promise<Response>((resolve) => (answer = resolve)));
  await mount(<Link />);
  await tap();
  expect(anchor().textContent).toBe('loading');
  await tap();
  expect(server).toHaveBeenCalledOnce();

  await mount(<p />);
  expect((server.mock.calls[0][1] as RequestInit).signal?.aborted).toBe(true);
  await act(async () => answer(new Response('late')));
  expect(app.saveFile).not.toHaveBeenCalled();
  expect(notify).not.toHaveBeenCalled();
});

it('says why a file could not be loaded or saved', async () => {
  server.mockResolvedValue(new Response('', { status: 403 }));
  await mount(<Link />);
  await tap();
  await vi.waitFor(() => expect(notify).toHaveBeenCalledWith('server.error.not_found', 'error'));
  expect(app.saveFile).not.toHaveBeenCalled();

  server.mockResolvedValue(new Response('file'));
  app.saveFile.mockRejectedValue(new Error('No app on this device can save files'));
  await tap();
  await vi.waitFor(() => expect(notify).toHaveBeenCalledWith('common.fileNotSaved', 'error'));
  expect(anchor().textContent).toBe('ready');
});

it('says that writing failed on a page that was left meanwhile', async () => {
  let fail = (_: Error) => {};
  app.saveFile.mockReturnValue(new Promise((_, reject) => (fail = reject)));
  await mount(<Link />);
  await tap();
  await vi.waitFor(() => expect(app.saveFile).toHaveBeenCalledOnce());
  await mount(<p />);
  await act(async () => fail(new Error('The file could not be written')));
  expect(notify).toHaveBeenCalledExactlyOnceWith('common.fileNotSaved', 'error');
});

it('tells when a text could not be saved', async () => {
  await mount(<TextButton />);
  const press = () => act(async () => document.querySelector('button')!.click());
  app.saveTextFile.mockResolvedValue(true);
  await press();
  expect(saved).toBe(true);
  expect(notify).not.toHaveBeenCalled();
  app.saveTextFile.mockRejectedValue(new Error('No app'));
  await press();
  expect(saved).toBe(false);
  expect(notify).toHaveBeenCalledExactlyOnceWith('common.fileNotSaved', 'error');
});
