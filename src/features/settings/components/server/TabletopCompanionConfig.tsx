import React, { useState } from 'react';
import {
  alpha,
  Box,
  Paper,
  Typography,
  TextField,
  Button,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Chip,
  CircularProgress,
  Alert,
} from '@mui/material';
import FolderIcon from '@mui/icons-material/FolderRounded';
import DeleteIcon from '@mui/icons-material/DeleteRounded';
import AddIcon from '@mui/icons-material/AddRounded';
import RefreshIcon from '@mui/icons-material/RefreshRounded';
import VpnLockIcon from '@mui/icons-material/VpnLockRounded';
import PublicOffIcon from '@mui/icons-material/PublicOffRounded';
import { useTranslation } from 'react-i18next';
import { settingsCardSx, settingsChipWrapSx } from '../../../../components/settings/settingsStyles';
import { ConfirmDialog } from '../../../../components/common/ConfirmDialog';
import { useTabletopCompanion } from './useTabletopCompanion';
import { LoadingState } from '../../../../components/common/LoadingState';

export const TabletopCompanionConfig: React.FC = () => {
  const { t } = useTranslation();
  const {
    isServerActive,
    directories,
    scanning,
    gamesCount,
    tunnelActive,
    loading,
    actionLoading,
    error,
    rescan,
    addDirectory,
    removeDirectory,
  } = useTabletopCompanion();

  const [newDir, setNewDir] = useState('');
  const [dirToDelete, setDirToDelete] = useState<string | null>(null);

  const handleAdd = async () => {
    if (!newDir.trim()) return;
    await addDirectory(newDir);
    setNewDir('');
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      {error && <Alert severity="error">{error}</Alert>}

      {/* 1. Status Card */}
      <Paper sx={settingsCardSx}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1.5,
            mb: 2,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Chip
              label={t('settings.companion_tabletop_status_games', {
                count: gamesCount,
              })}
              color="primary"
              variant="outlined"
            />
            {scanning && (
              <Chip
                icon={<CircularProgress size={14} color="inherit" />}
                label={t('settings.companion_tabletop_status_scanning')}
                color="warning"
                size="small"
              />
            )}
            <Chip
              icon={
                tunnelActive ? <VpnLockIcon fontSize="small" /> : <PublicOffIcon fontSize="small" />
              }
              label={
                tunnelActive
                  ? t('settings.companion_tabletop_tunnel_active')
                  : t('settings.companion_tabletop_tunnel_inactive')
              }
              color={tunnelActive ? 'info' : 'default'}
              size="small"
              variant="outlined"
              sx={settingsChipWrapSx}
            />
          </Box>

          <Button
            variant="outlined"
            size="small"
            startIcon={
              actionLoading ? <CircularProgress size={16} /> : <RefreshIcon fontSize="small" />
            }
            onClick={rescan}
            disabled={actionLoading || !isServerActive}
            sx={{ textTransform: 'none' }}
          >
            {t('settings.companion_tabletop_rescan')}
          </Button>
        </Box>
      </Paper>

      {/* 2. Directory Manager */}
      <Paper sx={settingsCardSx}>
        <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1.5 }}>
          {t('settings.companion_tabletop_dir_title')}
        </Typography>

        <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: 1, mb: 2 }}>
          <TextField
            size="small"
            fullWidth
            placeholder="/path/to/tabletop/games"
            slotProps={{ htmlInput: { 'aria-label': t('settings.companion_tabletop_dir_title') } }}
            value={newDir}
            onChange={(e) => setNewDir(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            disabled={actionLoading || !isServerActive}
          />
          <Button
            variant="contained"
            size="small"
            startIcon={<AddIcon />}
            onClick={handleAdd}
            disabled={!newDir.trim() || actionLoading || !isServerActive}
            sx={{ textTransform: 'none', px: 2, whiteSpace: 'nowrap', flexShrink: 0 }}
          >
            {t('settings.companion_tabletop_dir_add')}
          </Button>
        </Box>

        {loading ? (
          <LoadingState size={24} dense />
        ) : (
          <List dense disablePadding>
            {directories.map((dir) => (
              <ListItem
                key={dir}
                sx={{
                  bgcolor: (theme) => alpha(theme.palette.text.primary, 0.03),
                  borderRadius: 2,
                  mb: 0.75,
                  border: (theme) => `1px solid ${alpha(theme.palette.text.primary, 0.06)}`,
                }}
              >
                <FolderIcon sx={{ color: 'piece.red', mr: 1.5, fontSize: 20 }} />
                <ListItemText
                  primary={dir}
                  primaryTypographyProps={{
                    variant: 'body2',
                    fontFamily: 'monospace',
                    sx: { overflowWrap: 'anywhere' },
                  }}
                />
                {/* In the row, not a `secondaryAction`, which lies on top of the path (#2318). */}
                <IconButton
                  edge="end"
                  size="small"
                  onClick={() => setDirToDelete(dir)}
                  disabled={actionLoading}
                  aria-label={t('settings.companion_tabletop_dir_remove')}
                  sx={{ ml: 1, flexShrink: 0 }}
                >
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </ListItem>
            ))}
          </List>
        )}
      </Paper>

      <ConfirmDialog
        open={Boolean(dirToDelete)}
        title={t('settings.companion_tabletop_dir_remove')}
        message={dirToDelete || ''}
        confirmColor="error"
        onConfirm={() => {
          if (dirToDelete) removeDirectory(dirToDelete);
          setDirToDelete(null);
        }}
        onCancel={() => setDirToDelete(null)}
      />
    </Box>
  );
};
