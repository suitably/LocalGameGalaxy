import { Button, CircularProgress } from '@mui/material';
import ZipIcon from '@mui/icons-material/FolderZipRounded';
import { useTranslation } from 'react-i18next';
import { useFileLink } from '../../../../hooks/useSaveFile';
import { songArchiveName, songArchiveUrl } from '../../../../lib/companion/notesLibraryApi';
import type { CompanionSong } from '../../../../lib/companion/songScoresApi';

/** "Download folder (ZIP)" of "Manage files". */
export function SongArchiveButton({ song }: { song: CompanionSong }) {
  const { t } = useTranslation();
  const { link, isLoading } = useFileLink(songArchiveUrl(song.id), songArchiveName(song));
  return (
    <Button
      component="a"
      {...link}
      download
      startIcon={isLoading ? <CircularProgress size={20} /> : <ZipIcon />}
      aria-busy={isLoading}
      title={t('games.melodiq_notes.stage.files_zip_hint')}
      sx={{ mr: 'auto' }}
    >
      {t('games.melodiq_notes.stage.files_zip')}
    </Button>
  );
}
