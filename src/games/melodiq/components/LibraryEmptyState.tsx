import React from 'react';
import { alpha, Box, Typography, Button, Alert, CircularProgress } from '@mui/material';
import PublicIcon from '@mui/icons-material/PublicRounded';
import { useTranslation } from 'react-i18next';
import { useSongs } from '../hooks/useSongsCore';
import { isDeviceSongHost } from '../../../lib/deviceSongs';
import { companionConnection } from '../../../lib/companion/companionSettings';
import { FolderButton, SetUpServerButton } from './LibrarySourceButtons';

interface LibraryEmptyStateProps {
  hasConnectionError: boolean;
  isLoading: boolean;
  songsLength: number;
  isOnlineSearch: boolean;
  refreshSongs: () => void;
  isClient?: boolean;
  /** Offered where the page has an online search. */
  onSearchOnline?: () => void;
}

const EmptyPanel: React.FC<{ wide?: boolean; children: React.ReactNode }> = ({
  wide = false,
  children,
}) => (
  <Box
    sx={{
      width: '100%',
      textAlign: 'center',
      py: wide ? 6 : 8,
      px: 2,
      flexGrow: 1,
      minHeight: 0,
      overflowY: 'auto',
      maxWidth: wide ? 650 : 600,
      mx: 'auto',
    }}
  >
    {children}
  </Box>
);

const RetryButton: React.FC<{ onClick: () => void }> = ({ onClick }) => {
  const { t } = useTranslation();
  return (
    <Button onClick={onClick} variant="outlined">
      {t('melodiq.retry_connection')}
    </Button>
  );
};

export const LibraryEmptyState: React.FC<LibraryEmptyStateProps> = ({
  hasConnectionError,
  isLoading,
  songsLength,
  isOnlineSearch,
  refreshSongs,
  isClient,
  onSearchOnline,
}) => {
  const { t } = useTranslation();
  const { localLibrary } = useSongs();

  if (isLoading && songsLength === 0 && !hasConnectionError && !isOnlineSearch) {
    return (
      <EmptyPanel wide={false}>
        <CircularProgress size={32} aria-label={t('melodiq.loading_library')} />
        <Typography sx={{ mt: 2, color: 'text.secondary' }}>
          {t('melodiq.loading_library')}
        </Typography>
      </EmptyPanel>
    );
  }

  if (isClient) {
    if (hasConnectionError) {
      return (
        <EmptyPanel wide={true}>
          <Typography variant="h5">{t('melodiq.client_connection_error')}</Typography>
          <Typography sx={{ mt: 1, mb: 3, color: 'text.secondary' }}>
            {t('melodiq.client_connection_error_desc')}
          </Typography>
          <RetryButton onClick={refreshSongs} />
        </EmptyPanel>
      );
    }

    if (songsLength === 0 && !isOnlineSearch) {
      return (
        <EmptyPanel wide={false}>
          <Typography variant="h5">{t('melodiq.client_empty_library_title')}</Typography>
          <Typography sx={{ mt: 1, mb: 3, color: 'text.secondary' }}>
            {t('melodiq.client_empty_library_desc')}
          </Typography>
          <RetryButton onClick={refreshSongs} />
        </EmptyPanel>
      );
    }
    return null;
  }

  if (hasConnectionError) {
    return (
      <EmptyPanel wide={true}>
        <Typography variant="h5">{t('melodiq.cannot_connect')}</Typography>
        <Typography sx={{ mt: 1, mb: 3, color: 'text.secondary' }}>
          {t('melodiq.helper_required')}
        </Typography>

        {localLibrary.isSupported ? (
          <Box
            sx={{
              mb: 4,
              p: 2.5,
              bgcolor: (theme) => alpha(theme.palette.text.primary, 0.05),
              borderRadius: 2,
              border: (theme) => `1px solid ${alpha(theme.palette.text.primary, 0.1)}`,
            }}
          >
            <Typography variant="subtitle1" sx={{ fontWeight: 'bold', mb: 1 }}>
              {t('melodiq.lite_mode')}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {t('melodiq.local_folder_desc')}
            </Typography>

            <FolderButton />
          </Box>
        ) : (
          <Alert severity="info" sx={{ mb: 3, textAlign: 'left' }}>
            {t('melodiq.browser_unsupported_fs')}
          </Alert>
        )}

        <Box sx={{ display: 'flex', gap: 2, justifyContent: 'center', flexWrap: 'wrap' }}>
          <SetUpServerButton label={t('melodiq.setup_server')} />
          <RetryButton onClick={refreshSongs} />
        </Box>
      </EmptyPanel>
    );
  }

  if (songsLength === 0 && !isOnlineSearch && isDeviceSongHost()) {
    return (
      <EmptyPanel wide={false}>
        <Typography variant="h5">{t('melodiq.device_songs.empty_title')}</Typography>
        <Typography sx={{ mt: 1, mb: 3, color: 'text.secondary' }}>
          {t('melodiq.device_songs.empty_desc')}
        </Typography>
        {onSearchOnline && (
          <Button variant="contained" startIcon={<PublicIcon />} onClick={onSearchOnline}>
            {t('melodiq.search_online')}
          </Button>
        )}
      </EmptyPanel>
    );
  }

  if (songsLength === 0 && !isOnlineSearch) {
    const hasServer = companionConnection() !== null;
    return (
      <EmptyPanel wide={false}>
        <Typography variant="h5">{t('melodiq.empty_library_title')}</Typography>
        <Typography sx={{ mt: 1, mb: 3, color: 'text.secondary' }}>
          {t(hasServer ? 'melodiq.empty_library_desc' : 'melodiq.empty_library_no_server')}
        </Typography>

        {!localLibrary.isSupported && (
          <Alert severity="info" sx={{ mb: hasServer ? 0 : 3, textAlign: 'left' }}>
            {t('melodiq.browser_unsupported_fs')}
          </Alert>
        )}
        <Box sx={{ display: 'flex', gap: 2, justifyContent: 'center', flexWrap: 'wrap' }}>
          {localLibrary.isSupported && <FolderButton />}
          {!hasServer && <SetUpServerButton label={t('melodiq.empty_library_set_up_server')} />}
        </Box>
      </EmptyPanel>
    );
  }

  return null;
};
