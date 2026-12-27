import { useCallback, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../logic/db';
import {
  deviceFolders,
  supportsDirectoryPicker,
  pickAndSyncFolder,
  resyncAllFolders,
  syncFilesFromInput,
  removeFolder,
  removeSong,
} from '../logic/folderSync';

/** Local sheet-music library (IndexedDB) and the folder-sync actions that fill it. */
export const useSongLibrary = () => {
  // list rows only, the files are in `songFiles` (#1451)
  const songs = useLiveQuery(() => db.songs.orderBy('addedAt').reverse().toArray(), []);
  const handles = useLiveQuery(() => db.folders.toArray(), []);
  const librarySongs = useMemo(() => songs ?? [], [songs]);
  const storedFolders = useMemo(() => handles ?? [], [handles]);
  const folders = useMemo(
    () => deviceFolders(storedFolders, librarySongs),
    [storedFolders, librarySongs],
  );
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const runSync = useCallback(async (task: () => Promise<unknown>) => {
    setIsSyncing(true);
    try {
      await task();
    } finally {
      setIsSyncing(false);
    }
  }, []);

  const handleFolderFileInput = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = [...(e.target.files ?? [])];
      e.target.value = ''; // else choosing the same folder again is no change
      await runSync(() => syncFilesFromInput(files));
    },
    [runSync],
  );

  return {
    librarySongs,
    storedFolders,
    folders,
    isSyncing,
    supportsDirectoryPicker: supportsDirectoryPicker(),
    handleSyncFolder: () => runSync(pickAndSyncFolder),
    // the folders come from the live query so the permission prompt is still inside the click
    handleResyncFolders: () => runSync(() => resyncAllFolders(storedFolders)),
    handleFolderFileInput,
    handleRemoveFolder: removeFolder,
    handleRemoveSong: removeSong,
  };
};
