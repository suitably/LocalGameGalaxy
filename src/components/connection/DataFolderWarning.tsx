import React from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertTitle, Box, Typography } from '@mui/material';
import type { DataFolder, DataFolderKind } from './serverConfigTypes';
import { useUnmountedDataFolders } from './useUnmountedDataFolders';

/** The alert itself; empty list renders nothing. */
export const DataFolderAlert: React.FC<{ folders: DataFolder[] }> = ({ folders }) => {
  const { t } = useTranslation();
  if (folders.length === 0) return null;

  return (
    <Alert severity="warning" sx={{ my: 1.5 }}>
      <AlertTitle>{t('server.data_folders.title')}</AlertTitle>
      <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
        {folders.map((folder) => (
          <li key={`${folder.kind}:${folder.path}`}>
            {t(`server.data_folders.kind.${folder.kind}`)}{' '}
            <Typography
              component="span"
              sx={{ fontFamily: 'monospace', fontSize: '0.875rem', overflowWrap: 'anywhere' }}
            >
              {folder.path}
            </Typography>
          </li>
        ))}
      </Box>
      <Typography variant="body2" sx={{ mt: 0.5 }}>
        {t('server.data_folders.explanation')}
      </Typography>
    </Alert>
  );
};

/**
 * Warns that server folders are not on a Docker volume: their files go with the container (#942).
 * Checks once when mounted; change its `key` when the folders change.
 */
export const DataFolderWarning: React.FC<{ kinds?: DataFolderKind[] }> = ({ kinds }) => {
  const folders = useUnmountedDataFolders(kinds);
  return <DataFolderAlert folders={folders} />;
};
