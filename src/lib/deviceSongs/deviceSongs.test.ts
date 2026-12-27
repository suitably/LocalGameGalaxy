// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CompanionRequestError } from '../companion/companionRequest';
import { setHelperActive, setHelperServer } from '../companion/companionSettings';

const native = vi.hoisted(() => ({ value: true, plugin: true }));
const plugin = vi.hoisted(() => ({
  list: vi.fn(),
  writeText: vi.fn(),
  removeFolder: vi.fn(),
  downloadAudio: vi.fn(),
  cancelDownload: vi.fn(),
  searchVideos: vi.fn(),
  usdbAccount: vi.fn(),
  usdbLogin: vi.fn(),
  usdbLogout: vi.fn(),
  usdbRequest: vi.fn(),
  addListener: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => native.value,
    isPluginAvailable: (name: string) => native.plugin && name === 'SongStore',
    convertFileSrc: (path: string) => `https://localhost/_capacitor_file_${path}`,
  },
  registerPlugin: () => plugin,
}));

import { answerOnDevice, onDeviceSongsChanged, openDeviceDirectory, signInToUsdb } from './index';
import {
  clearDeviceDownloads,
  SONG_STORED,
  videoOfLyrics,
  type DeviceDownloadJob,
} from './deviceDownloads';
import { deviceSongFolder, songBaseName } from './deviceSongIds';
import { storedFileUrl } from './songStorePlugin';

const LYRICS_PAGE = `<textarea name="txt">#TITLE:Waterloo
#ARTIST:ABBA
#MP3:ABBA - Waterloo.mp3
#VIDEO:v=vvvvvvvvvvv,a=aaaaaaaaaaa,co=x.jpg
#VIDEOGAP:3
#BPM:300
: 0 4 10 My
E</textarea>`;
const LIST_PAGE =
  '<tr data-songid="123"><td>ABBA</td><td><a href="?link=detail&id=123">Waterloo</a></td></tr>';
const REQUEST = { usdbId: '123', artist: 'ABBA', title: 'Waterloo', videoMode: 'stream' };
const PATH = 'ABBA - Waterloo/ABBA - Waterloo.txt';

const post = (body: unknown) =>
  answerOnDevice('/api/usdb/download', { method: 'POST', body: JSON.stringify(body) }) as Promise<{
    jobIds: string[];
  }>;
const jobs = () => answerOnDevice('/api/usdb/jobs') as Promise<DeviceDownloadJob[]>;
const ended = async (jobId: string) =>
  vi.waitFor(async () => {
    const job = (await jobs()).find((j) => j.jobId === jobId);
    if (!job || job.status === 'pending' || job.status === 'running') throw new Error('not ended');
    return job;
  });

async function all<T>(items: AsyncIterable<T>): Promise<T[]> {
  const list: T[] = [];
  for await (const item of items) list.push(item);
  return list;
}

let emitProgress: (event: { jobId: string; percent: number }) => void;

beforeEach(async () => {
  await clearDeviceDownloads();
  vi.resetAllMocks();
  localStorage.clear();
  native.value = true;
  native.plugin = true;
  plugin.list.mockResolvedValue({ root: '/data/songs', files: [] });
  plugin.writeText.mockResolvedValue(undefined);
  plugin.removeFolder.mockResolvedValue(undefined);
  plugin.cancelDownload.mockResolvedValue(undefined);
  plugin.downloadAudio.mockResolvedValue({ audio: 'x.m4a', cover: 'x-cover.jpg' });
  plugin.searchVideos.mockResolvedValue({
    videos: [{ id: 'fffffffffff', title: 'Hit', duration: 185, uploader: 'U' }],
  });
  plugin.usdbRequest.mockImplementation(({ page }: { page: string }) =>
    Promise.resolve({ status: 200, body: page === 'list' ? LIST_PAGE : LYRICS_PAGE }),
  );
  plugin.addListener.mockImplementation((_event: string, listener: typeof emitProgress) => {
    emitProgress = listener;
    return Promise.resolve({ remove: () => Promise.resolve() });
  });
});

describe('who answers', () => {
  it('leaves everything to the server in a browser and in an app without the plugin', () => {
    native.value = false;
    expect(answerOnDevice('/api/usdb/jobs')).toBeNull();
    native.value = true;
    native.plugin = false;
    expect(answerOnDevice('/api/usdb/jobs')).toBeNull();
  });

  it('leaves it to a server that was entered, but not to one that is switched off', () => {
    setHelperServer('http://192.168.1.5:3000', 'token');
    expect(answerOnDevice('/api/usdb/jobs')).toBeNull();
    setHelperActive(false);
    expect(answerOnDevice('/api/usdb/jobs')).not.toBeNull();
  });

  it('refuses what needs a server', async () => {
    await expect(
      answerOnDevice('/api/separator/job', { method: 'POST', body: '[]' }),
    ).rejects.toMatchObject({ status: 501 });
    expect(await answerOnDevice('/api/separator/jobs')).toEqual([]);
  });
});

describe('search', () => {
  it('asks USDB for artist and title and lists a song once', async () => {
    const answer = await answerOnDevice('/api/usdb/search?q=abba%20gold');
    expect(answer).toMatchObject({ songs: [{ usdbId: '123', artist: 'ABBA', title: 'Waterloo' }] });
    const forms = plugin.usdbRequest.mock.calls.map(([{ form }]) => new URLSearchParams(form));
    expect(forms.map((f) => [f.get('interpret'), f.get('title')])).toEqual([
      ['abba gold', ''],
      ['', 'abba gold'],
    ]);
  });

  it('says that a login is needed the way a server does', async () => {
    plugin.usdbRequest.mockRejectedValue(
      Object.assign(new Error('no login'), { code: 'LOGIN_REQUIRED' }),
    );
    const error: unknown = await answerOnDevice('/api/usdb/search?q=abba')?.catch((e) => e);
    expect(error).toBeInstanceOf(CompanionRequestError);
    expect(error).toMatchObject({ status: 409, code: 'usdb_login_required' });
  });

  it('tells a refused login from USDB being down', async () => {
    plugin.usdbLogin.mockRejectedValue(new Error('timeout'));
    await expect(signInToUsdb('a', 'b')).rejects.toMatchObject({ status: 502 });
  });

  it('answers a YouTube search in the shape of the server', async () => {
    expect(await answerOnDevice('/api/youtube/search?q=abba&limit=500')).toEqual([
      expect.objectContaining({
        id: 'fffffffffff',
        duration_string: '3:05',
        url: 'https://www.youtube.com/watch?v=fffffffffff',
      }),
    ]);
    expect(plugin.searchVideos).toHaveBeenCalledWith({ query: 'abba', limit: 25 });
  });
});

describe('download', () => {
  it('stores the recording the lyrics were timed to and writes the .txt last', async () => {
    const changed = vi.fn();
    const stop = onDeviceSongsChanged(changed);
    const { jobIds } = await post(REQUEST);
    const job = await ended(jobIds[0]);
    stop();
    expect(job).toMatchObject({ status: 'done', progress: 100, songId: `device:${PATH}` });
    expect(plugin.downloadAudio).toHaveBeenCalledWith({
      jobId: jobIds[0],
      videoId: 'aaaaaaaaaaa',
      folder: 'ABBA - Waterloo',
      name: 'ABBA - Waterloo',
    });
    const [{ path, text }] = plugin.writeText.mock.calls[0];
    expect(path).toBe(PATH);
    expect(text).toContain('#MP3:x.m4a');
    expect(text).toContain('#COVER:x-cover.jpg');
    expect(text).toContain('#VIDEO:https://www.youtube.com/watch?v=aaaaaaaaaaa');
    expect(text).not.toContain('#VIDEOGAP');
    expect(text).toContain(': 0 4 10 My');
    expect(changed).toHaveBeenCalledOnce();
  });

  it('takes a search hit when that video is gone', async () => {
    plugin.downloadAudio.mockRejectedValueOnce(new Error('ERROR: Video unavailable'));
    const { jobIds } = await post(REQUEST);
    expect((await ended(jobIds[0])).status).toBe('done');
    expect(plugin.downloadAudio.mock.calls[1][0]).toMatchObject({ videoId: 'fffffffffff' });
  });

  it('reports a failed job and writes no song', async () => {
    plugin.downloadAudio.mockRejectedValue(new Error('ERROR: blocked'));
    const { jobIds } = await post(REQUEST);
    expect(await ended(jobIds[0])).toMatchObject({ status: 'error', error: 'ERROR: blocked' });
    expect(plugin.writeText).not.toHaveBeenCalled();
  });

  it('does not store a song without notes', async () => {
    plugin.usdbRequest.mockResolvedValue({
      status: 200,
      body: '<textarea>#TITLE:X\n#ARTIST:Y\nE</textarea>',
    });
    const { jobIds } = await post(REQUEST);
    expect((await ended(jobIds[0])).status).toBe('error');
    expect(plugin.downloadAudio).not.toHaveBeenCalled();
  });

  it('signs in anew when the lyrics page has none', async () => {
    plugin.usdbRequest.mockResolvedValueOnce({ status: 200, body: '<p>please log in</p>' });
    const { jobIds } = await post(REQUEST);
    expect((await ended(jobIds[0])).status).toBe('done');
    expect(plugin.usdbRequest).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 'gettxt', songId: '123', freshLogin: true }),
    );
  });

  it('keeps one job per song, shows its progress and forgets it when cancelled', async () => {
    let fail: (e: Error) => void = () => undefined;
    plugin.downloadAudio.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    const { jobIds } = await post(REQUEST);
    expect((await post([REQUEST])).jobIds).toEqual(jobIds);
    await vi.waitFor(() => expect(plugin.downloadAudio).toHaveBeenCalled());
    emitProgress({ jobId: jobIds[0], percent: 50 });
    expect((await jobs())[0]).toMatchObject({ status: 'running', progress: 53 });

    await answerOnDevice(`/api/usdb/jobs/${jobIds[0]}`, { method: 'DELETE' });
    expect(plugin.cancelDownload).toHaveBeenCalledWith({ jobId: jobIds[0] });
    fail(new Error('cancelled'));
    await expect(answerOnDevice(`/api/usdb/status/${jobIds[0]}`)).rejects.toThrow('Job not found');
    // no second try with another video
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(plugin.downloadAudio).toHaveBeenCalledOnce();
    expect(plugin.writeText).not.toHaveBeenCalled();
  });

  it('replaces a stored song, but not for a phone that may only add songs (#2233)', async () => {
    const stored = { root: '/data/songs', files: [{ path: PATH, size: 1, modified: 1 }] };
    plugin.list.mockResolvedValue(stored);
    const forPhone = { ...REQUEST, newSongsOnly: true };
    await expect(post([forPhone])).rejects.toMatchObject({ status: 403 });
    expect(await jobs()).toEqual([]);

    const other = { ...forPhone, usdbId: '124', title: 'Fernando' };
    const { jobIds, ...rest } = await post([forPhone, other]);
    expect(rest).toMatchObject({ refused: [{ artist: 'ABBA', title: 'Waterloo' }] });
    expect((await ended(jobIds[0])).status).toBe('done');

    const own = await post(REQUEST);
    expect((await ended(own.jobIds[0])).status).toBe('done');
  });

  it('keeps a song that was stored while the download of a phone waited (#2233)', async () => {
    plugin.list.mockResolvedValueOnce({ root: '/data/songs', files: [] });
    plugin.list.mockResolvedValue({ root: '/data/songs', files: [{ path: PATH }] });
    const { jobIds } = await post({ ...REQUEST, newSongsOnly: true });
    expect(await ended(jobIds[0])).toMatchObject({ status: 'error', error: SONG_STORED });
    expect(plugin.downloadAudio).not.toHaveBeenCalled();
  });

  it('lets two phones that want one song wait for one job (#2233)', async () => {
    // two entries of USDB for it
    const forPhone = { ...REQUEST, newSongsOnly: true };
    const { jobIds } = await post([forPhone, { ...forPhone, usdbId: '124' }]);
    expect(jobIds[1]).toBe(jobIds[0]);
    expect((await ended(jobIds[0])).status).toBe('done');
    expect(plugin.downloadAudio).toHaveBeenCalledOnce();
  });

  it('downloads nothing when it is cancelled while it looks for a stored song (#2233)', async () => {
    const empty = { root: '/data/songs', files: [] };
    plugin.list.mockResolvedValueOnce(empty).mockImplementationOnce(async () => {
      await clearDeviceDownloads();
      return empty;
    });
    await post({ ...REQUEST, newSongsOnly: true });
    await vi.waitFor(() => expect(plugin.cancelDownload).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(plugin.downloadAudio).not.toHaveBeenCalled();
  });

  it.each([
    ['another site', { ...REQUEST, youtubeUrl: 'http://192.168.1.1/admin' }],
    ['no USDB number', { ...REQUEST, usdbId: '1&link=x' }],
    ['a change of a stored song', { ...REQUEST, songId: `device:${PATH}` }],
    ['no object', null],
  ])('refuses %s', async (_, body) => {
    await expect(post(body)).rejects.toMatchObject({ status: 400 });
  });
});

describe('delete', () => {
  const id = 'device:Blink #1 - 100%/song.txt';

  it.each([
    ['as Melodiq sends it', id],
    ['as a phone sends it', encodeURIComponent(id)],
  ])('removes the folder, %s, also while a server is in use', async (_, songId) => {
    setHelperServer('http://192.168.1.5:3000', 'token');
    await answerOnDevice(`/api/songs/${songId}`, { method: 'DELETE' });
    expect(plugin.removeFolder).toHaveBeenCalledWith({ folder: 'Blink #1 - 100%' });
  });

  it('leaves a server song to the server', () => {
    setHelperServer('http://192.168.1.5:3000', 'token');
    expect(answerOnDevice('/api/songs/abc', { method: 'DELETE' })).toBeNull();
  });
});

describe('names and addresses', () => {
  it('makes file names Android takes', () => {
    expect(songBaseName('AC/DC', ' T.N.T.  ')).toBe('ACDC - T.N.T');
    expect(songBaseName('..', '???')).toBe('');
    const long = songBaseName('ä'.repeat(200), 'x');
    expect(new TextEncoder().encode(long).length).toBeLessThanOrEqual(180);
  });

  it('knows the folder of a device song only', () => {
    expect(deviceSongFolder(`device:${PATH}`)).toBe('ABBA - Waterloo');
    expect(deviceSongFolder('device:loose.txt')).toBeUndefined();
    expect(deviceSongFolder('local:a/b.txt')).toBeUndefined();
  });

  it('encodes what would end the path of a URL', () => {
    expect(storedFileUrl('/data/songs', 'A #1/50%?.txt')).toBe(
      'https://localhost/_capacitor_file_/data/songs/A%20%231/50%25%3F.txt',
    );
  });

  it('reads the video of USDB lyrics', () => {
    expect(videoOfLyrics('#VIDEO:v=vvvvvvvvvvv,co=c.jpg')).toBe('vvvvvvvvvvv');
    expect(videoOfLyrics('#VIDEO:co=c.jpg')).toBeNull();
  });
});

it('shows the songs folder as directory handles', async () => {
  plugin.list.mockResolvedValue({
    root: '/data/songs',
    files: [{ path: PATH, size: 3, modified: 5 }],
  });
  const fetchFile = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('abc'));
  const root = await openDeviceDirectory();
  const [[folderName, folder]] = await all(root.entries());
  expect(folderName).toBe('ABBA - Waterloo');
  const [[, handle]] = await all((folder as FileSystemDirectoryHandle).entries());
  const file = await (handle as FileSystemFileHandle).getFile();
  expect(await file.text()).toBe('abc');
  expect(file.type).toBe('text/plain');
  expect(fetchFile).toHaveBeenCalledWith(
    'https://localhost/_capacitor_file_/data/songs/ABBA%20-%20Waterloo/ABBA%20-%20Waterloo.txt',
  );
});
