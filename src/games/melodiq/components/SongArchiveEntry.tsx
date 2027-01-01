import { CircularProgress, ListItemButton, ListItemIcon, ListItemText } from '@mui/material';
import ZipIcon from '@mui/icons-material/FolderZipRounded';
import { useTranslation } from 'react-i18next';
import { useFileLink } from '../../../hooks/useSaveFile';

export interface SongArchive {
  url: string;
  /** Used where the app saves the file itself; a browser takes the server's name. */
  name: string;
}

/** The song menu's entry that saves the whole song folder as a ZIP. */
export function SongArchiveEntry({ url, name }: SongArchive) {
  const { t } = useTranslation();
  const { link, isLoading } = useFileLink(url, name);
  return (
    <ListItemButton component="a" {...link} download aria-busy={isLoading}>
      <ListItemIcon>{isLoading ? <CircularProgress size={24} /> : <ZipIcon />}</ListItemIcon>
      <ListItemText
        primary={t('melodiq.download_zip_title')}
        secondary={t('melodiq.download_zip_desc')}
      />
    </ListItemButton>
  );
}
