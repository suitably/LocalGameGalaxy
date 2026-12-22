import React, { useState, useRef } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Box,
  Typography,
  CircularProgress,
  Alert,
  Stack,
  LinearProgress,
} from '@mui/material';
import CloudDownloadIcon from '@mui/icons-material/CloudDownloadRounded';
import UploadFileIcon from '@mui/icons-material/UploadFileRounded';
import PlayArrowIcon from '@mui/icons-material/PlayArrowRounded';
import { useTranslation } from 'react-i18next';
import { useWorkshopImport } from '../../hooks/useWorkshopImport';
import { isValidWorkshopInput } from '../../logic/steamWorkshopApi';
import { WorkshopMetaPreview } from './WorkshopMetaPreview';
import { ImportReportView } from './ImportReportView';
import { WorkshopRightsNotice } from './WorkshopRightsNotice';

interface ImportWorkshopDialogProps {
  open: boolean;
  onClose: () => void;
  onPlayGame: (gameId: string) => void;
  /** Prefills the Workshop field (a link or an item id). */
  initialUrl?: string;
}

export const ImportWorkshopDialog: React.FC<ImportWorkshopDialogProps> = ({
  open,
  onClose,
  onPlayGame,
  initialUrl = '',
}) => {
  const { t } = useTranslation();
  const [url, setUrl] = useState(initialUrl);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const {
    status,
    meta,
    game,
    error,
    progress,
    storedOnServer,
    serverError,
    loadMeta,
    importViaServer,
    importFromFile,
    reset,
  } = useWorkshopImport();

  const handleClose = () => {
    reset();
    setUrl('');
    onClose();
  };

  const handleLoadMeta = () => {
    if (isValidWorkshopInput(url)) {
      loadMeta(url);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) importFromFile(file);
  };

  const busyText: Partial<Record<typeof status, string>> = {
    loading_meta: t('games.tabletop.workshop_loading_meta'),
    downloading: t('games.tabletop.workshop_downloading'),
    parsing: t('games.tabletop.workshop_parsing'),
    storing: t('games.tabletop.workshop.storing'),
  };
  const isLoading = status in busyText || status === 'caching';

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t('games.tabletop.import_workshop')}</DialogTitle>

      <DialogContent dividers>
        <Stack spacing={2.5}>
          {/* URL Input */}
          <TextField
            fullWidth
            label={t('games.tabletop.workshop_url_label')}
            placeholder="https://steamcommunity.com/sharedfiles/filedetails/?id=..."
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleLoadMeta();
            }}
            disabled={isLoading || status === 'success'}
            size="small"
          />

          {/* Search Button */}
          {status === 'idle' || status === 'error' ? (
            <Box display="flex" gap={1}>
              <Button
                variant="contained"
                onClick={handleLoadMeta}
                disabled={!isValidWorkshopInput(url)}
                startIcon={<CloudDownloadIcon />}
              >
                {t('games.tabletop.workshop_load_info')}
              </Button>
              <Button
                variant="outlined"
                onClick={() => fileInputRef.current?.click()}
                startIcon={<UploadFileIcon />}
              >
                {t('games.tabletop.workshop_upload_manual')}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.vtt,.pcio,.zip"
                style={{ display: 'none' }}
                onChange={handleFileUpload}
              />
            </Box>
          ) : null}

          {/* Loading States */}
          {busyText[status] && (
            <Box display="flex" alignItems="center" gap={1.5}>
              <CircularProgress size={20} />
              <Typography variant="body2">{busyText[status]}</Typography>
            </Box>
          )}

          {status === 'caching' && (
            <Stack spacing={1} data-testid="tabletop-import-caching">
              <Typography variant="body2">
                {t('games.tabletop.workshop_caching', {
                  done: progress?.done ?? 0,
                  total: progress?.total ?? 0,
                })}
              </Typography>
              <LinearProgress
                variant={progress ? 'determinate' : 'indeterminate'}
                value={progress ? (100 * progress.done) / Math.max(1, progress.total) : undefined}
              />
            </Stack>
          )}

          {/* Error */}
          {error && <Alert severity="error">{error}</Alert>}

          {/* Meta Preview */}
          {meta &&
            (status === 'meta_loaded' ||
              status === 'downloading' ||
              status === 'parsing' ||
              status === 'storing') && <WorkshopMetaPreview meta={meta} />}

          {/* Source, author and rights (D4): for every import, before and after it runs */}
          {(meta || game?.format === 'tts-workshop') && (
            <WorkshopRightsNotice workshopId={meta?.id} creatorId={meta?.creatorId} />
          )}

          {/* Import Button */}
          {status === 'meta_loaded' && meta?.fileUrl && (
            <Button
              variant="contained"
              color="primary"
              onClick={importViaServer}
              startIcon={<CloudDownloadIcon />}
              fullWidth
            >
              {t('games.tabletop.workshop_import_via_server')}
            </Button>
          )}

          {status === 'meta_loaded' && !meta?.fileUrl && (
            <Alert severity="warning">{t('games.tabletop.workshop_no_file_url')}</Alert>
          )}

          {/* Success */}
          {status === 'success' && game && (
            <Alert
              severity="success"
              action={
                <Button
                  color="inherit"
                  size="small"
                  startIcon={<PlayArrowIcon />}
                  onClick={() => {
                    onPlayGame(game.id);
                    handleClose();
                  }}
                >
                  {t('games.tabletop.workshop_play_now')}
                </Button>
              }
            >
              {t('games.tabletop.workshop_success', {
                name: game.name,
              })}
            </Alert>
          )}

          {status === 'success' && storedOnServer && (
            <Alert severity="info">{t('games.tabletop.workshop.stored_on_server')}</Alert>
          )}
          {status === 'success' && serverError && (
            <Alert severity="warning">
              {t('games.tabletop.workshop.store_failed', { error: serverError })}
            </Alert>
          )}

          {status === 'success' && game?.importReport && (
            <ImportReportView report={game.importReport} />
          )}
        </Stack>
      </DialogContent>

      <DialogActions>
        <Button onClick={handleClose} variant="outlined">
          {t('common.close')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
