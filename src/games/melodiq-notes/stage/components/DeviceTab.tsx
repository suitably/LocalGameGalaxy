import { Box, Button, IconButton, Stack, TextField, Typography } from '@mui/material';
import DeleteIcon from '@mui/icons-material/DeleteRounded';
import FileIcon from '@mui/icons-material/InsertDriveFileRounded';
import FolderIcon from '@mui/icons-material/FolderOpenRounded';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../../components/common/ConfirmDialog';
import { EmptyState } from '../../../../components/common/EmptyState';
import { useSongLibrary } from '../../hooks/useSongLibrary';
import type { StoredSheetMusic } from '../../logic/db';
import type { DemoSong } from '../../types';
import { queryMatcher } from '../../../../lib/utils/searchText';
import { BuiltInSongs } from './BuiltInSongs';
import { DeviceFolders } from './DeviceFolders';
import { DeviceSongButton } from './DeviceSongButton';

interface OptionTileProps {
  icon: ReactNode;
  title: string;
  hint: string;
  disabled?: boolean;
  onClick: () => void;
}

function OptionTile({ icon, title, hint, disabled, onClick }: OptionTileProps) {
  return (
    <Button
      variant="outlined"
      startIcon={icon}
      disabled={disabled}
      onClick={onClick}
      sx={{ flex: 1, justifyContent: 'flex-start', textAlign: 'left', textTransform: 'none' }}
    >
      <Box>
        <Typography variant="body2" fontWeight={700}>
          {title}
        </Typography>
        <Typography variant="body2" color="text.secondary" component="div">
          {hint}
        </Typography>
      </Box>
    </Button>
  );
}

/** What the player is asked about before it is removed. */
interface Removal {
  message: string;
  run: () => Promise<void>;
}

interface DeviceTabProps {
  /** Opens one file without storing it. */
  onOpenFile: (file: File) => void;
  /** Plays a score imported from a folder (kept in this browser, works offline). */
  onPlay: (song: StoredSheetMusic) => void;
  onPlayBuiltIn: (song: DemoSong) => void;
}

/** Everything on this device: the built-in songs, a single file, or a folder imported into this browser. */
export function DeviceTab({ onOpenFile, onPlay, onPlayBuiltIn }: DeviceTabProps) {
  const { t } = useTranslation();
  const k = (key: string) => t(`games.melodiq_notes.stage.${key}`);
  const lib = useSongLibrary();
  const fileRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [removal, setRemoval] = useState<Removal | null>(null);
  const shown = useMemo(() => {
    const matches = queryMatcher(query);
    return lib.librarySongs.filter((s) => matches(`${s.artist} ${s.title} ${s.fileName}`));
  }, [lib.librarySongs, query]);
  return (
    <Stack spacing={1.5}>
      <BuiltInSongs onPlay={onPlayBuiltIn} />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
        <OptionTile
          icon={<FileIcon />}
          title={k('open_file')}
          hint={k('open_file_hint')}
          onClick={() => fileRef.current?.click()}
        />
        <OptionTile
          icon={<FolderIcon />}
          title={k('import_folder')}
          hint={k('import_folder_hint')}
          disabled={lib.isSyncing}
          onClick={() =>
            lib.supportsDirectoryPicker ? void lib.handleSyncFolder() : folderRef.current?.click()
          }
        />
        <input
          ref={fileRef}
          type="file"
          hidden
          accept=".mxl,.musicxml,.xml,.mid,.midi,.gp"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) onOpenFile(f);
          }}
        />
        <input
          ref={folderRef}
          type="file"
          hidden
          multiple
          {...{ webkitdirectory: '' }}
          onChange={(e) => void lib.handleFolderFileInput(e)}
        />
      </Stack>
      {lib.storedFolders.length > 0 && (
        <Button
          size="small"
          sx={{ alignSelf: 'flex-start' }}
          disabled={lib.isSyncing}
          onClick={() => void lib.handleResyncFolders()}
        >
          {k('resync_folders')}
        </Button>
      )}
      {lib.folders.length > 0 && (
        <DeviceFolders
          folders={lib.folders}
          disabled={lib.isSyncing}
          onRemove={({ id, name, songCount: count }) =>
            setRemoval({
              message: t('games.melodiq_notes.stage.remove_folder_confirm', { name, count }),
              run: () => lib.handleRemoveFolder(id),
            })
          }
        />
      )}
      {lib.librarySongs.length === 0 ? (
        lib.folders.length === 0 && <EmptyState dense message={k('device_empty')} />
      ) : (
        <TextField
          size="small"
          type="search"
          label={k('device_search')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {lib.librarySongs.length > 0 && shown.length === 0 && (
        <EmptyState dense message={t('common.nothingFoundFor', { query: query.trim() })} />
      )}
      {shown.map((s) => (
        <Stack key={s.id} direction="row" spacing={0.5}>
          <DeviceSongButton
            title={s.title}
            artist={s.artist}
            fileName={s.fileName}
            onClick={() => onPlay(s)}
          />
          {/* a song of a folder goes with its folder: the next re-sync would bring it back */}
          {!s.folderId && (
            <IconButton
              disabled={lib.isSyncing}
              aria-label={t('games.melodiq_notes.stage.remove_named', { name: s.title })}
              onClick={() =>
                setRemoval({
                  message: t('games.melodiq_notes.stage.remove_song_confirm', { name: s.title }),
                  run: () => lib.handleRemoveSong(s.id),
                })
              }
            >
              <DeleteIcon />
            </IconButton>
          )}
        </Stack>
      ))}
      {removal && (
        <ConfirmDialog
          open
          message={removal.message}
          confirmText={k('remove')}
          confirmColor="error"
          onConfirm={() => {
            void removal.run();
            setRemoval(null);
          }}
          onCancel={() => setRemoval(null)}
        />
      )}
    </Stack>
  );
}
