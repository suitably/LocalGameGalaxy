/** The device library on a real Dexie database (in-memory IndexedDB). */
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildMidi, vlq } from '../../../../modules/music-score/__tests__/fixtures';
import { db, type StoredSheetMusic, type StoredSongFile } from '../db';
import { loadStoredSong } from '../deviceSong';
import { deviceFolders, removeFolder, removeSong, syncFilesFromInput } from '../folderSync';

const MIDI = buildMidi(480, [[...vlq(0), 0x90, 60, 100, ...vlq(480), 0x80, 60, 0]]);

/** A file as the folder input hands it over; without a path as a plain file input does. */
const file = (path: string, data: Uint8Array = MIDI) => {
  const f = new File([new Uint8Array(data)], path.split('/').pop()!);
  Object.defineProperty(f, 'webkitRelativePath', { value: path.includes('/') ? path : '' });
  return f;
};
const songIds = async () => (await db.songs.toCollection().primaryKeys()).sort();
const fileIds = async () => (await db.songFiles.toCollection().primaryKeys()).sort();

/** The database as version 1 wrote it: list fields and content in one row. */
async function openVersion1() {
  const old = new Dexie('MelodiqNotesDB');
  old.version(1).stores({
    songs: 'id, title, artist, folderId, addedAt',
    folders: 'id, name, updatedAt',
  });
  await old.open();
  return old;
}
const oldRow = (id: string, content: Omit<StoredSongFile, 'id'>, fileName = `${id}.mid`) => ({
  id,
  title: id,
  artist: '',
  baseBpm: 90,
  fileName,
  addedAt: 1,
  ...content,
});

beforeEach(async () => {
  db.close({ disableAutoOpen: false });
  await Dexie.delete('MelodiqNotesDB');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterAll(() => db.close());

describe('upgrade to version 2 (#1450, #1451)', () => {
  it('moves the files out of the song rows and keeps every song playable', async () => {
    const old = await openVersion1();
    const scoreData = new Uint8Array(MIDI).buffer;
    await old
      .table('songs')
      .bulkAdd([
        oldRow('midi', { scoreData }),
        { ...oldRow('text', { xmlContent: '<score/>' }, 'text.xml'), folderId: 'f1' },
      ]);
    await old.table('folders').add({ id: 'f1', name: 'Songs', updatedAt: 1 });
    old.close();

    await db.open();
    const songs = await db.songs.orderBy('id').toArray();
    expect(songs).toEqual([
      { id: 'midi', title: 'midi', artist: '', baseBpm: 90, fileName: 'midi.mid', addedAt: 1 },
      {
        id: 'text',
        title: 'text',
        artist: '',
        baseBpm: 90,
        fileName: 'text.xml',
        addedAt: 1,
        folderId: 'f1',
      },
    ]);
    expect(await db.songFiles.get('text')).toEqual({ id: 'text', xmlContent: '<score/>' });
    const midi = loadStoredSong('midi.mid', await db.songFiles.get('midi'));
    expect(midi.song.parts[0].notes).toHaveLength(1);
    expect(await db.folders.count()).toBe(1);
  });

  it('finds a song by its file name through the index', async () => {
    await syncFilesFromInput([file('Songs/a.mid'), file('Songs/b.mid')]);
    const found: StoredSheetMusic | undefined = await db.songs
      .where('fileName')
      .equals('b.mid')
      .first();
    expect(found?.id).toBe('input:Songs/b.mid');
    expect(found).not.toHaveProperty('scoreData');
  });
});

describe('syncFilesFromInput (webkitdirectory fallback)', () => {
  it('imports only supported score files and counts unreadable ones as skipped', async () => {
    const result = await syncFilesFromInput([
      file('a.mid'),
      file('b.MIDI'),
      file('notes.txt'),
      file('broken.mid', new Uint8Array([1, 2, 3])),
    ]);
    expect(result.imported.map((s) => s.fileName)).toEqual(['a.mid', 'b.MIDI']);
    expect(result.skipped).toBe(1);
    expect(result.imported.every((s) => s.folderId === undefined)).toBe(true);
    expect(await songIds()).toEqual(await fileIds());
  });

  it('writes nothing for an unsupported selection', async () => {
    expect(await syncFilesFromInput([file('readme.md')])).toEqual({ imported: [], skipped: 0 });
    expect(await db.songs.count()).toBe(0);
  });

  it('importing the same folder again replaces its songs (#1628)', async () => {
    const folder = () => [file('Songs/a.mid'), file('Songs/sub/a.mid'), file('Songs/b.mid')];
    await syncFilesFromInput(folder());
    await syncFilesFromInput([...folder(), file('Songs/new.mid')]);
    const ids = [
      'input:Songs/a.mid',
      'input:Songs/b.mid',
      'input:Songs/new.mid',
      'input:Songs/sub/a.mid',
    ];
    expect(await songIds()).toEqual(ids);
    expect(await fileIds()).toEqual(ids);
  });

  it('files without a path are replaced by name', async () => {
    await syncFilesFromInput([file('a.mid'), file('b.mid')]);
    await syncFilesFromInput([file('a.mid')]);
    expect(await db.songs.count()).toBe(2);
  });

  it('does not delete the songs of another folder with the same name', async () => {
    await syncFilesFromInput([file('Scores/first.mid')]);
    await syncFilesFromInput([file('Scores/second.mid')]);
    expect(await db.songs.count()).toBe(2);
  });

  it('replaces the copies that older versions stored, and only those', async () => {
    const { imported } = await syncFilesFromInput([file('Songs/a.mid')]);
    const { title, artist } = imported[0];
    await removeSong(imported[0].id);
    const copy = { ...oldRow('copy-1', {}, 'a.mid'), title, artist };
    await db.songs.bulkAdd([
      copy,
      { ...copy, id: 'copy-2' },
      { ...copy, id: 'in-a-folder', folderId: 'f1' },
      { ...copy, id: 'other-song', title: 'Something else' },
    ]);
    await syncFilesFromInput([file('Songs/a.mid')]);
    expect(await songIds()).toEqual(['in-a-folder', 'input:Songs/a.mid', 'other-song']);
  });
});

describe('folders and removal (#1629)', () => {
  it('lists folders with a handle and folders of the file input, with their song counts', async () => {
    const { imported } = await syncFilesFromInput([
      file('Songs/a.mid'),
      file('Songs/b.mid'),
      file('loose.mid'),
    ]);
    const songs = [...imported, { folderId: 'f1' }];
    const handles = [
      { id: 'f1', name: 'Scores' },
      { id: 'f2', name: 'Empty' },
    ];
    expect(deviceFolders(handles, songs)).toEqual([
      { id: 'f1', name: 'Scores', songCount: 1 },
      { id: 'f2', name: 'Empty', songCount: 0 },
      { id: 'input:Songs', name: 'Songs', songCount: 2 },
    ]);
  });

  it('removes a folder or a single song together with the stored files', async () => {
    await syncFilesFromInput([file('Songs/a.mid'), file('loose.mid'), file('other.mid')]);
    await removeFolder('input:Songs');
    expect(await songIds()).toEqual(['input:/loose.mid', 'input:/other.mid']);
    await removeSong('input:/loose.mid');
    expect(await songIds()).toEqual(['input:/other.mid']);
    expect(await fileIds()).toEqual(['input:/other.mid']);
  });
});
