import {
  Button,
  DialogActions,
  DialogContent,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import ZipIcon from '@mui/icons-material/FolderZipRounded';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../../components/common/ConfirmDialog';
import { songArchiveUrl } from '../../../../lib/companion/notesLibraryApi';
import type { CompanionSong } from '../../../../lib/companion/songScoresApi';
import type { ServerRights } from '../../../../lib/companion/useServerRights';
import { NotesDialogFrame } from '../../components/NotesDialogFrame';
import { canEditSongMeta, songFileRows, type SongFileRow } from '../logic/songFileEdits';
import { useFolderAlignment } from '../useFolderAlignment';
import { useSongFilesManager } from '../useSongFilesManager';
import { RecordingSearch } from './RecordingSearch';
import { ScoreAlignmentLine } from './ScoreAlignmentLine';
import { SongFileRowItem } from './SongFileRowItem';
import { SongFilesAddBar } from './SongFilesAddBar';
import { useIsPhone } from '../../../../hooks/useBreakpoint';
import { ErrorAlert } from '../../components/ErrorAlert';

interface SongFilesDialogProps {
  song: CompanionSong;
  /** What the server key may do; renaming, moving and a new recording are hidden without the right. */
  rights: ServerRights;
  /** `changed`: something was stored on the server, so the library reloads. */
  onClose: (changed: boolean) => void;
}

/**
 * Manages one song folder from the Notes library: names of its scores, title and artist (songs
 * without `.txt`), aligning its scores with the recording, adding, downloading and deleting scores
 * and extra recordings. Mounted only
 * while open, so every opening starts from the song as listed.
 */
export function SongFilesDialog({ song: initial, rights, onClose }: SongFilesDialogProps) {
  const { t } = useTranslation();
  const k = (key: string, opts?: Record<string, unknown>) =>
    t(`games.melodiq_notes.stage.${key}`, opts ?? {});
  const phone = useIsPhone();
  const m = useSongFilesManager(initial, rights);
  const aligner = useFolderAlignment(m.song);
  const [deleting, setDeleting] = useState<SongFileRow | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const rows = songFileRows(m.song);
  const scores = rows.filter((r) => r.kind === 'score');
  const recordings = rows.filter((r) => r.kind === 'recording');
  const dirty = m.update.kind !== 'none' || aligner.pendingCount > 0;
  const busy = m.busy || aligner.running;

  const close = () => (dirty ? setDiscarding(true) : onClose(m.changed));
  const save = async () => {
    const stored = await m.storeAll(aligner.savePending);
    if (stored) onClose(true);
  };
  const row = (r: SongFileRow) => (
    <SongFileRowItem
      key={r.file}
      row={r}
      label={m.draft.labels[r.file] ?? ''}
      disabled={busy}
      onLabel={(label) => m.setLabel(r.file, label)}
      onDelete={() => setDeleting(r)}
    />
  );
  const scoreRow = (r: SongFileRow) => (
    <Stack key={r.file} spacing={0.5}>
      {row(r)}
      <ScoreAlignmentLine
        row={aligner.rows[r.file]}
        disabled={busy}
        onAlign={() => void aligner.align(r.file)}
      />
    </Stack>
  );

  return (
    <NotesDialogFrame
      open
      onClose={close}
      maxWidth="sm"
      fullScreen={phone}
      title={k('files_title', { title: m.song.title })}
    >
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <ErrorAlert error={m.error} onClose={m.clearError} />
          {m.canRename ? (
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <TextField
                size="small"
                fullWidth
                label={k('files_song_artist')}
                value={m.draft.artist}
                disabled={busy}
                onChange={(e) => m.setArtist(e.target.value)}
              />
              <TextField
                size="small"
                fullWidth
                required
                label={k('files_song_title')}
                value={m.draft.title}
                disabled={busy}
                error={m.update.kind === 'invalid'}
                helperText={m.update.kind === 'invalid' ? k('files_title_required') : undefined}
                onChange={(e) => m.setTitle(e.target.value)}
              />
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {k(canEditSongMeta(m.song) ? 'files_meta_denied' : 'files_meta_locked')}
            </Typography>
          )}
          <Typography variant="subtitle2">{k('files_scores')}</Typography>
          {scores.length ? (
            scores.map(scoreRow)
          ) : (
            <Typography variant="body2">{k('no_scores')}</Typography>
          )}
          {scores.length > 0 && (
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={1}
              alignItems={{ xs: 'flex-start', sm: 'center' }}
            >
              <Button
                variant="outlined"
                size="small"
                disabled={busy || !aligner.canAlignAll}
                onClick={() => void aligner.alignAll()}
                sx={{ flexShrink: 0 }}
              >
                {k('files_align_all')}
              </Button>
              <Typography variant="body2" color="text.secondary">
                {k('files_align_hint')}
              </Typography>
            </Stack>
          )}
          <Typography variant="subtitle2">{k('files_recordings')}</Typography>
          {recordings.map(row)}
          <Typography variant="body2" color="text.secondary">
            {k('files_recordings_hint')}
          </Typography>
          <RecordingSearch
            song={m.song}
            canEdit={rights.allowSongEditing}
            disabled={busy}
            onReplaced={m.adopt}
          />
          <SongFilesAddBar m={m} disabled={busy} onMoved={() => onClose(true)} />
          {m.busy && <LinearProgress />}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button
          component="a"
          href={songArchiveUrl(m.song.id)}
          download
          startIcon={<ZipIcon />}
          title={k('files_zip_hint')}
          sx={{ mr: 'auto' }}
        >
          {k('files_zip')}
        </Button>
        <Button onClick={close}>{t('common.close')}</Button>
        <Button
          variant="contained"
          disabled={busy || m.update.kind === 'invalid' || !dirty}
          onClick={() => void save()}
        >
          {t('common.save')}
        </Button>
      </DialogActions>
      <ConfirmDialog
        open={!!deleting}
        title={k('files_delete')}
        message={k(
          deleting?.kind === 'score'
            ? 'files_delete_score_confirm'
            : 'files_delete_recording_confirm',
          { file: deleting?.file ?? '' },
        )}
        confirmText={t('common.delete')}
        confirmColor="error"
        onConfirm={() => {
          if (deleting) void m.remove(deleting);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
      <ConfirmDialog
        open={discarding}
        title={k('files_discard')}
        message={k('files_discard_confirm')}
        confirmText={k('files_discard_action')}
        confirmColor="warning"
        onConfirm={() => onClose(m.changed)}
        onCancel={() => setDiscarding(false)}
      />
    </NotesDialogFrame>
  );
}
