import { useState, useEffect, useCallback, useRef } from 'react';
import db from '../db';
import {
  scanLocalDirectory,
  revokeLocalCoverUrls,
  type LocalSong,
  type ScanProgress,
} from '../logic/localLibraryProvider';
import { createLogger } from '../../../lib/logger';

const log = createLogger('useLocalLibrary');

type FolderPermissionStatus = 'granted' | 'prompt' | 'denied' | 'none';

export interface UseLocalLibraryResult {
  isSupported: boolean;
  hasFolder: boolean;
  folderName: string | null;
  permissionStatus: FolderPermissionStatus;
  isScanning: boolean;
  scanProgress: ScanProgress | null;
  localSongs: LocalSong[];
  selectFolder: () => Promise<boolean>;
  requestFolderPermission: () => Promise<boolean>;
  rescanFolder: () => Promise<void>;
  disconnectFolder: () => Promise<void>;
}

interface RunningScan {
  folder: FileSystemDirectoryHandle;
  controller: AbortController;
  done: Promise<void>;
}

const STORAGE_FOLDER_ID = 'melodiq_local_library';

export function useLocalLibrary(): UseLocalLibraryResult {
  const isSupported = typeof window !== 'undefined' && 'showDirectoryPicker' in window;

  const [folderHandle, setFolderHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [folderName, setFolderName] = useState<string | null>(null);
  const [permissionStatus, setPermissionStatus] = useState<FolderPermissionStatus>(
    isSupported ? 'none' : 'none',
  );
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [localSongs, setLocalSongs] = useState<LocalSong[]>([]);

  /** The folder in use: null for none, undefined until the stored one was read. */
  const folderRef = useRef<FileSystemDirectoryHandle | null | undefined>(undefined);
  /** The scan whose songs count. A replaced one is aborted and sets nothing any more. */
  const scanRef = useRef<RunningScan | null>(null);

  const cancelScan = useCallback(() => {
    scanRef.current?.controller.abort();
    scanRef.current = null;
  }, []);

  /** Reads the folder; joins a running scan of the same handle and replaces that of another. */
  const performScan = useCallback(
    (folder: FileSystemDirectoryHandle): Promise<void> => {
      if (scanRef.current?.folder === folder) return scanRef.current.done;
      cancelScan();

      const controller = new AbortController();
      const { signal } = controller;
      const scan = async () => {
        setIsScanning(true);
        setScanProgress({ scannedFolders: 0, scannedFiles: 0, foundSongs: 0 });
        try {
          log.debug(`Scanning directory: ${folder.name}...`);
          const songs = await scanLocalDirectory(folder, setScanProgress, { signal });
          if (signal.aborted) return;
          log.debug(`Scan complete: ${songs.length} songs found.`);
          setLocalSongs(songs);
        } catch (err) {
          if (signal.aborted) return;
          console.error('[useLocalLibrary] Error during directory scan:', err);
        }
        scanRef.current = null;
        setIsScanning(false);
      };
      const done = scan();
      scanRef.current = { folder, controller, done };
      return done;
    },
    [cancelScan],
  );

  useEffect(() => cancelScan, [cancelScan]);

  // Load persisted handle on initial mount
  useEffect(() => {
    if (!isSupported) return;

    let mounted = true;

    const restoreHandle = async () => {
      try {
        const stored = await db.folderHandles.get(STORAGE_FOLDER_ID);
        if (!stored || !stored.handle || !mounted) return;
        // Another folder was picked in the meantime
        if (folderRef.current !== undefined) return;

        folderRef.current = stored.handle;
        setFolderHandle(stored.handle);
        setFolderName(stored.name);

        const perm: PermissionState = await stored.handle.queryPermission({ mode: 'read' });
        if (!mounted || folderRef.current !== stored.handle) return;
        setPermissionStatus(perm as FolderPermissionStatus);

        if (perm === 'granted') {
          await performScan(stored.handle);
        }
      } catch (err) {
        console.warn('[useLocalLibrary] Failed to restore folder handle from IndexedDB:', err);
      }
    };

    restoreHandle();

    return () => {
      mounted = false;
    };
  }, [isSupported, performScan]);

  const selectFolder = useCallback(async (): Promise<boolean> => {
    if (!isSupported) {
      console.warn('[useLocalLibrary] File System Access API is not supported in this browser');
      return false;
    }

    try {
      const handle: FileSystemDirectoryHandle = await window.showDirectoryPicker({
        id: 'melodiq_local_songs',
        mode: 'read',
      });

      if (!handle) return false;

      // Save to IndexedDB
      await db.folderHandles.put({
        id: STORAGE_FOLDER_ID,
        handle,
        name: handle.name,
        updatedAt: Date.now(),
      });

      folderRef.current = handle;
      setFolderHandle(handle);
      setFolderName(handle.name);
      setPermissionStatus('granted');
      setLocalSongs([]);

      await performScan(handle);
      return true;
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        console.error('[useLocalLibrary] Failed to select folder:', err);
      }
      return false;
    }
  }, [isSupported, performScan]);

  const requestFolderPermission = useCallback(async (): Promise<boolean> => {
    if (!folderHandle) return false;

    try {
      const perm: PermissionState = await folderHandle.requestPermission({ mode: 'read' });
      if (folderRef.current !== folderHandle) return false;
      setPermissionStatus(perm as FolderPermissionStatus);

      if (perm === 'granted') {
        await performScan(folderHandle);
        return true;
      }
      return false;
    } catch (err) {
      console.error('[useLocalLibrary] Failed to request folder permission:', err);
      return false;
    }
  }, [folderHandle, performScan]);

  const rescanFolder = useCallback(async (): Promise<void> => {
    if (folderHandle && permissionStatus === 'granted') {
      await performScan(folderHandle);
    }
  }, [folderHandle, permissionStatus, performScan]);

  const disconnectFolder = useCallback(async (): Promise<void> => {
    folderRef.current = null;
    cancelScan();
    revokeLocalCoverUrls();
    try {
      await db.folderHandles.delete(STORAGE_FOLDER_ID);
    } catch (e) {
      console.warn('[useLocalLibrary] Failed to delete folder handle:', e);
    }
    setFolderHandle(null);
    setFolderName(null);
    setPermissionStatus('none');
    setLocalSongs([]);
    setIsScanning(false);
    setScanProgress(null);
  }, [cancelScan]);

  return {
    isSupported,
    hasFolder: Boolean(folderHandle),
    folderName,
    permissionStatus,
    isScanning,
    scanProgress,
    localSongs,
    selectFolder,
    requestFolderPermission,
    rescanFolder,
    disconnectFolder,
  };
}
