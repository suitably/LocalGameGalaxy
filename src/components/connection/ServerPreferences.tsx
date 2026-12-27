import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Box,
  Button,
  Typography,
  Paper,
  FormControlLabel,
  Switch,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Alert,
  FormHelperText,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircleRounded';
import { SettingsCardHeader } from './SettingsCardHeader';
import { settingsCardSx } from '../settings/settingsStyles';
import { companionRequest } from '../../lib/companion/companionHttp';
import { companionErrorText } from '../../lib/companion/companionErrorText';
import { useServerCanManage } from '../../lib/companion/useServerCanManage';
import type { ServerPreferencesResponse, DownloadMode } from './serverConfigTypes';
import { LoadingState } from '../common/LoadingState';
import { isHelperActive } from '../../lib/companion/companionSettings';
import { onServerConnectionChanged } from '../../lib/companion/companionSettingsEvents';

export const ServerPreferences: React.FC = () => {
  const { t } = useTranslation();
  const [isServerActive, setIsServerActive] = useState(() => isHelperActive());
  const [downloadMode, setDownloadMode] = useState<DownloadMode>('stream');
  const [autoSeparation, setAutoSeparation] = useState(false);

  const [loading, setLoading] = useState(false);
  // what the controls show is only known after a load; saving before would write the defaults
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canManage = useServerCanManage();

  const loadPreferences = useCallback(async () => {
    if (!isHelperActive()) return;
    setLoading(true);
    setError(null);
    setLoadFailed(false);
    try {
      const data = await companionRequest<ServerPreferencesResponse>('/api/config/preferences');
      if (data?.defaultDownloadMode) {
        setDownloadMode(data.defaultDownloadMode);
      }
      if (typeof data?.autoVocalSeparation === 'boolean') {
        setAutoSeparation(data.autoVocalSeparation);
      }
    } catch (err: unknown) {
      setLoadFailed(true);
      setError(companionErrorText(t, err, t('server.preferences.error_load')));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    const handleUpdate = () => {
      const active = isHelperActive();
      setIsServerActive(active);
      if (active) {
        loadPreferences();
      }
    };

    handleUpdate();
    return onServerConnectionChanged(handleUpdate);
  }, [loadPreferences]);

  /** Sends the changed field only; `undo` puts the control back when the server refuses it. */
  const savePreferences = async (change: Partial<ServerPreferencesResponse>, undo: () => void) => {
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      await companionRequest('/api/config/preferences', {
        method: 'POST',
        body: JSON.stringify(change),
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch (err: unknown) {
      undo();
      setError(companionErrorText(t, err, t('server.preferences.error_save')));
    } finally {
      setSaving(false);
    }
  };

  const handleModeChange = (mode: DownloadMode) => {
    const previous = downloadMode;
    setDownloadMode(mode);
    void savePreferences({ defaultDownloadMode: mode }, () => setDownloadMode(previous));
  };

  const handleAutoSeparationChange = (checked: boolean) => {
    setAutoSeparation(checked);
    void savePreferences({ autoVocalSeparation: checked }, () => setAutoSeparation(!checked));
  };

  const disabled = saving || loadFailed || !canManage;

  if (!isServerActive) {
    return null;
  }

  return (
    <Paper sx={settingsCardSx}>
      <SettingsCardHeader
        title={t('server.preferences.title')}
        description={t('server.preferences.desc')}
        action={
          savedNotice && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: 'success.main' }}>
              <CheckCircleIcon fontSize="small" />
              <Typography variant="caption" sx={{ fontWeight: 'bold' }}>
                {t('server.preferences.saved')}
              </Typography>
            </Box>
          )
        }
      />

      {!canManage && (
        <Alert severity="info" sx={{ my: 1.5 }}>
          {t('server.directories.owner_only')}
        </Alert>
      )}

      {error && (
        <Alert
          severity="error"
          sx={{ my: 1.5 }}
          action={
            loadFailed && (
              <Button color="inherit" size="small" onClick={() => void loadPreferences()}>
                {t('common.retry')}
              </Button>
            )
          }
        >
          {error}
        </Alert>
      )}

      {loading ? (
        <LoadingState size={28} dense />
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, mt: 1 }}>
          {/* Video Download Mode */}
          <Box>
            <FormControl fullWidth size="small" disabled={disabled}>
              <InputLabel id="download-mode-label">
                {t('server.preferences.download_mode')}
              </InputLabel>
              <Select
                labelId="download-mode-label"
                value={downloadMode}
                label={t('server.preferences.download_mode')}
                onChange={(e) => handleModeChange(e.target.value as DownloadMode)}
              >
                <MenuItem value="stream">{t('server.preferences.mode_stream')}</MenuItem>
                <MenuItem value="mp4">{t('server.preferences.mode_mp4')}</MenuItem>
                <MenuItem value="none">{t('server.preferences.mode_none')}</MenuItem>
              </Select>
              <FormHelperText>{t('server.preferences.download_mode_desc')}</FormHelperText>
            </FormControl>
          </Box>

          {/* Auto Vocal Separation */}
          <Box sx={{ bgcolor: 'action.hover', p: 1.5, borderRadius: 2 }}>
            <FormControlLabel
              control={
                <Switch
                  checked={autoSeparation}
                  onChange={(e) => handleAutoSeparationChange(e.target.checked)}
                  disabled={disabled}
                  color="primary"
                />
              }
              label={
                <Typography variant="subtitle2">
                  {t('server.preferences.auto_separation')}
                </Typography>
              }
            />
            <Typography variant="body2" color="text.secondary" sx={{ ml: 4, mt: 0.5 }}>
              {t('server.preferences.auto_separation_desc')}
            </Typography>
          </Box>
        </Box>
      )}
    </Paper>
  );
};
