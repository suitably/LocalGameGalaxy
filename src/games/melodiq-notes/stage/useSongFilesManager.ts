import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { companionErrorText } from '../../../lib/companion/companionErrorText';
import {
  deleteSongFile,
  mergeLibrarySong,
  updateSongMeta,
  uploadSongFile,
} from '../../../lib/companion/notesLibraryApi';
import { getCompanionSong, type CompanionSong } from '../../../lib/companion/songScoresApi';
import type { ServerRights } from '../../../lib/companion/useServerRights';
import {
  canEditSongMeta,
  initialDraft,
  metaUpdate,
  type SongFileRow,
  type SongFilesDraft,
} from './logic/songFileEdits';

/** Keeps the user's unsaved labels when the song is re-read after an upload or delete. */
function mergeDraft(draft: SongFilesDraft, song: CompanionSong): SongFilesDraft {
  const fresh = initialDraft(song);
  const labels = Object.fromEntries(
    Object.entries(fresh.labels).map(([file, label]) => [file, draft.labels[file] ?? label]),
  );
  return { ...draft, labels };
}

/**
 * State of the "manage files" dialog of one library song: the song as the server last answered,
 * the edited draft, and the actions (save labels / title / artist, upload, delete).
 * `changed` tells the library to reload once the dialog closes. `canRename` and `canMove` say what
 * the song and the rights of the server key allow (#2196).
 */
export function useSongFilesManager(initial: CompanionSong, rights: ServerRights) {
  const { t } = useTranslation();
  const [song, setSong] = useState(initial);
  const [draft, setDraft] = useState(() => initialDraft(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);

  const run = useCallback(
    async (action: () => Promise<CompanionSong | null>) => {
      setBusy(true);
      setError(null);
      try {
        const next = await action();
        if (next) {
          setSong(next);
          setDraft((d) => mergeDraft(d, next));
        }
        setChanged(true);
        return true;
      } catch (e) {
        setError(companionErrorText(t, e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [t],
  );

  const canRename = canEditSongMeta(song) && rights.allowSongEditing;
  const canMove = canEditSongMeta(song) && rights.allowSongDeletion;
  const update = metaUpdate(song, draft, canRename);

  const save = useCallback(async () => {
    if (update.kind !== 'update') return update.kind === 'none';
    return run(() => updateSongMeta(song.id, update.input));
  }, [run, song.id, update]);

  /** Saves the edited names and whatever else waits for "Save" (aligned marks); true when all worked. */
  const storeAll = useCallback(
    async (alsoStore: () => Promise<boolean>) => {
      if (update.kind === 'invalid') return false;
      const meta = update.kind === 'update' ? await save() : true;
      if (!meta) return false;
      try {
        if (await alsoStore()) setChanged(true);
        return true;
      } catch (e) {
        setError(companionErrorText(t, e));
        return false;
      }
    },
    [update.kind, save, t],
  );

  /** Uploads files; `label` names a single score in `song.json` (#563). */
  const upload = useCallback(
    (files: File[], label?: string) =>
      run(async () => {
        let latest: CompanionSong | null = null;
        const name = files.length === 1 ? label : undefined;
        for (const file of files) {
          latest = (await uploadSongFile(song.id, file, name)).song ?? latest;
          // a later file may fail; the stored ones still need a library reload
          setChanged(true);
        }
        return latest ?? getCompanionSong(song.id);
      }),
    [run, song.id],
  );

  const remove = useCallback(
    (row: SongFileRow) =>
      run(async () => {
        await deleteSongFile(song.id, row.file);
        return getCompanionSong(song.id);
      }),
    [run, song.id],
  );

  /** Moves this song's files into another song (#563); this song is gone afterwards. */
  const merge = useCallback(
    (intoId: string) =>
      run(async () => {
        await mergeLibrarySong(song.id, intoId);
        return null;
      }),
    [run, song.id],
  );

  /** The song as another action (a new recording) left it on the server. */
  const adopt = useCallback((next: CompanionSong) => void run(async () => next), [run]);

  const setTitle = (title: string) => setDraft((d) => ({ ...d, title }));
  const setArtist = (artist: string) => setDraft((d) => ({ ...d, artist }));
  const setLabel = (file: string, label: string) =>
    setDraft((d) => ({ ...d, labels: { ...d.labels, [file]: label } }));

  return {
    song,
    draft,
    canRename,
    canMove,
    update,
    busy,
    error,
    changed,
    clearError: () => setError(null),
    setTitle,
    setArtist,
    setLabel,
    save,
    storeAll,
    upload,
    remove,
    merge,
    adopt,
  };
}

export type SongFilesManager = ReturnType<typeof useSongFilesManager>;
