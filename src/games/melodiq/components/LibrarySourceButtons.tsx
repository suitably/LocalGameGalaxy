/** The two ways to songs an empty library offers: a folder on this device and a server. */
import React from 'react';
import { Button } from '@mui/material';
import FolderOpenIcon from '@mui/icons-material/FolderOpenRounded';
import LockOpenIcon from '@mui/icons-material/LockOpenRounded';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { settingsPath } from '../../../lib/settingsRoutes';
import { useSongs } from '../hooks/useSongsCore';

/** Picks the song folder, or asks for the access a picked one lost with the last visit. */
export const FolderButton: React.FC = () => {
  const { t } = useTranslation();
  const { localLibrary } = useSongs();
  return localLibrary.hasFolder && localLibrary.permissionStatus === 'prompt' ? (
    <Button
      variant="contained"
      color="warning"
      startIcon={<LockOpenIcon />}
      onClick={localLibrary.requestFolderPermission}
    >
      {t('melodiq.grant_folder_permission')}
    </Button>
  ) : (
    <Button
      variant="contained"
      color="primary"
      startIcon={<FolderOpenIcon />}
      onClick={localLibrary.selectFolder}
    >
      {t('melodiq.open_local_folder')}
    </Button>
  );
};

/** Settings → Server opens the setup wizard (OS download + auto-pairing). */
export const SetUpServerButton: React.FC<{ label: string }> = ({ label }) => {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <Button
      variant="outlined"
      color="primary"
      onClick={() =>
        navigate(settingsPath({ kind: 'app', section: 'connectivity', highlight: 'setup' }), {
          state: { from: location.pathname + location.search },
        })
      }
    >
      {label}
    </Button>
  );
};
