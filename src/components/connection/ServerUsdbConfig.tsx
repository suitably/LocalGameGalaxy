import React from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button, Paper, TextField, CircularProgress, Alert, Chip, Link } from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNewRounded';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import HelpOutlineIcon from '@mui/icons-material/HelpOutlineRounded';
import ArrowBackIcon from '@mui/icons-material/ArrowBackRounded';
import { SettingsCardHeader } from './SettingsCardHeader';
import { settingsCardSx } from '../settings/settingsStyles';
import { UsdbMissingBanner } from './usdb/UsdbMissingBanner';
import { UsdbPasswordField } from './usdb/UsdbPasswordField';
import { useUsdbCredentials } from './usdb/useUsdbCredentials';
import { LoadingState } from '../common/LoadingState';
import { useServerCanManage } from '../../lib/companion/useServerCanManage';

export interface ServerUsdbConfigProps {
  autoFocusUsdb?: boolean;
  onBackToGame?: () => void;
}

export const ServerUsdbConfig: React.FC<ServerUsdbConfigProps> = ({
  autoFocusUsdb,
  onBackToGame,
}) => {
  const { t } = useTranslation();
  const canManage = useServerCanManage();
  const isMissingUsdbParam =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('missing_usdb') === '1';
  const showMissingBanner = autoFocusUsdb ?? isMissingUsdbParam;
  const {
    isServerActive,
    username,
    setUsername,
    password,
    setPassword,
    hasPassword,
    loading,
    testing,
    feedback,
    isConfigured,
    usernameInputRef,
    passwordInputRef,
    saveAndTest,
  } = useUsdbCredentials(showMissingBanner);

  if (!isServerActive) {
    return null;
  }

  return (
    <Paper sx={settingsCardSx}>
      <SettingsCardHeader
        title={t('server.usdb.title')}
        description={t('server.usdb.desc')}
        titleAdornment={
          <Chip
            icon={isConfigured ? <CheckCircleOutlineIcon /> : <HelpOutlineIcon />}
            label={
              isConfigured
                ? t('server.usdb.status_configured')
                : t('server.usdb.status_not_configured')
            }
            size="small"
            color={isConfigured ? 'success' : 'default'}
            variant="outlined"
          />
        }
      >
        <Link
          href="https://usdb.animux.de"
          target="_blank"
          rel="noopener noreferrer"
          variant="body2"
          sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, mt: 0.5 }}
        >
          {t('server.usdb.open_site')}
          <OpenInNewIcon sx={{ fontSize: 14 }} />
        </Link>
      </SettingsCardHeader>

      {showMissingBanner && !isConfigured && <UsdbMissingBanner />}

      {loading ? (
        <LoadingState size={28} dense />
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
          <TextField
            size="small"
            fullWidth
            disabled={!canManage}
            inputRef={usernameInputRef}
            label={t('server.usdb.username')}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="john_doe"
          />

          <UsdbPasswordField
            value={password}
            hasPassword={hasPassword}
            inputRef={passwordInputRef}
            onChange={setPassword}
          />

          {!canManage && <Alert severity="info">{t('server.directories.owner_only')}</Alert>}

          {feedback && (
            <Alert severity={feedback.type} sx={{ mt: 1 }}>
              {feedback.text}
            </Alert>
          )}

          <Box
            sx={{
              display: 'flex',
              justifyContent: onBackToGame ? 'space-between' : 'flex-end',
              alignItems: 'center',
              mt: 1,
            }}
          >
            {onBackToGame && (
              <Button variant="outlined" onClick={onBackToGame} startIcon={<ArrowBackIcon />}>
                {t('server.usdb.back_to_game')}
              </Button>
            )}
            <Button
              variant="contained"
              onClick={saveAndTest}
              disabled={!canManage || !username.trim() || testing}
              startIcon={testing ? <CircularProgress size={16} color="inherit" /> : undefined}
            >
              {testing ? t('server.usdb.testing') : t('server.usdb.save_and_test')}
            </Button>
          </Box>
        </Box>
      )}
    </Paper>
  );
};
