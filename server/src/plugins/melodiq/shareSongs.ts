import fs from 'node:fs';
import path from 'node:path';
import type { Song } from '../../core/types';
import { folderFiles, statFile } from '../share/itemFiles';
import type { LocalFile, LocalItem, ShareKind } from '../share/kinds';
import { lyricsOf } from '../share/lyrics';
import { songMetaOf } from '../share/remote/songMeta';
import { getSongCache, initialScan, refreshSongFolder } from './services/scanner';
import { isLibraryRoot } from './services/songArchive';
import { songCreationRoot } from './services/songFolder';

/**
 * A song's files: its whole folder, or, for a loose song in a library root, only the files the
 * song itself names (the folder is the library).
 */
async function songFiles(song: Song): Promise<LocalFile[]> {
  if (!isLibraryRoot(song.folder)) return folderFiles(song.folder);
  const named = [
    song.txtPath,
    song.audio,
    song.video,
    song.cover,
    song.background,
    song.originalAudio,
    song.instrumentalAudio,
    song.vocalsAudio,
  ].filter((p): p is string => typeof p === 'string' && path.isAbsolute(p));
  const inFolder = [...new Set(named)].filter(
    (p) => path.dirname(path.resolve(p)) === path.resolve(song.folder),
  );
  const files = await Promise.all(inFolder.map((p) => statFile(p, path.basename(p))));
  return files.filter((f): f is LocalFile => f !== null);
}

const songItem = (song: Song): LocalItem => ({
  item: {
    kind: 'song',
    id: song.id,
    title: song.title,
    creator: song.artist || null,
    folder: isLibraryRoot(song.folder) ? '' : path.basename(song.folder),
    ...(song.karaoke && song.hasSeparation ? { stems: true as const } : {}),
  },
  files: () => songFiles(song),
  details: (files) => {
    const meta = songMetaOf(song, files);
    const txt = files.find((f) => f.path === song.txtPath);
    const lyrics = txt && lyricsOf(song.txtContent, txt.mtimeMs);
    return { ...(meta ? { song: meta } : {}), ...(lyrics ? { lyrics } : {}) };
  },
});

// Only the exact id counts: different songs can share a former one (`findSongById`), and files
// would be added to the wrong song.
const songWithId = (id: string) => getSongCache().find((s) => s.id === id);

/** The song library in a library share (ADR-0015 decision 4). */
export const songShare: ShareKind = {
  kind: 'song',
  ready: initialScan,
  list: () => getSongCache().map(songItem),
  find: (id) => {
    const song = songWithId(id);
    return song ? songItem(song) : null;
  },
  folderOf: (id) => {
    const song = songWithId(id);
    return song && fs.existsSync(song.folder) ? song.folder : null;
  },
  targetRoot: songCreationRoot,
  index: async (folder) => {
    await refreshSongFolder(folder);
  },
};
