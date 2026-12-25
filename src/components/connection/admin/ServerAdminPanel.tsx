import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { alpha, Box, Button, Typography, Paper, TextField, Alert } from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import RefreshIcon from '@mui/icons-material/RefreshRounded';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { settingsCardSx } from '../../settings/settingsStyles';
import { useServerApiKeys, type ApiKey } from '../hooks/useServerApiKeys';
import { ApiKeyTable } from './ApiKeyTable';
import { CreateKeyDialog } from './CreateKeyDialog';
import { EditKeyDialog } from './EditKeyDialog';
import { QrCodeDialog } from './QrCodeDialog';
import QRCode from 'qrcode';
import { LoadingState } from '../../common/LoadingState';
import { useNotify } from '../../../hooks/notifyContextCore';
import { useCopyConnectionLink } from '../useCopyConnectionLink';
import { DeleteKeyDialog } from './DeleteKeyDialog';
import { getHelperUrl, isHelperActive } from '../../../lib/companion/companionSettings';

export const ServerAdminPanel: React.FC = () => {
  const { t } = useTranslation();
  const { apiKeys, loadStatus, error, fetchApiKeys, createKey, updateKey, deleteKey } =
    useServerApiKeys();

  const [createOpen, setCreateOpen] = useState(false);
  const [editKey, setEditKey] = useState<ApiKey | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<ApiKey | null>(null);
  const notify = useNotify();
  const copyConnectionLink = useCopyConnectionLink();

  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrKeyName, setQrKeyName] = useState('');
  const [qrFullLink, setQrFullLink] = useState('');

  const [webAppUrl, setWebAppUrl] = useState(() =>
    storage.get(STORAGE_KEYS.SHARE_WEBAPP_URL, window.location.origin),
  );

  const handleWebAppUrlChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setWebAppUrl(e.target.value);
    storage.set(STORAGE_KEYS.SHARE_WEBAPP_URL, e.target.value);
  };

  const generateConnectionLink = (key: ApiKey): string => {
    const cleanWeb = webAppUrl.trim().replace(/\/$/, '');
    const helperUrl = getHelperUrl();
    const cleanServer = helperUrl.trim().replace(/\/$/, '');
    return `${cleanWeb}/?serverUrl=${encodeURIComponent(cleanServer)}&token=${encodeURIComponent(key.token)}`;
  };

  const copyLink = (key: ApiKey) => {
    void copyConnectionLink(generateConnectionLink(key));
  };

  const showQR = async (key: ApiKey) => {
    try {
      const link = generateConnectionLink(key);
      const dataUrl = await QRCode.toDataURL(link, { width: 300, margin: 2 });
      setQrDataUrl(dataUrl);
      setQrKeyName(key.name);
      setQrFullLink(link);
      setQrOpen(true);
    } catch {
      notify(t('server.admin.error_qr_failed'), 'error');
    }
  };

  if (!isHelperActive()) return null;

  return (
    <Paper sx={settingsCardSx}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
            {t('server.admin.title')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('server.admin.desc')}
          </Typography>
        </Box>
        {loadStatus === 'loaded' && (
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => setCreateOpen(true)}
            sx={{ borderRadius: 999, px: 3 }}
          >
            {t('server.admin.create')}
          </Button>
        )}
      </Box>

      {loadStatus === 'idle' && (
        <Alert
          severity="info"
          sx={{
            mt: 2,
            bgcolor: (theme) => alpha(theme.palette.secondary.main, 0.1),
            border: (theme) => `1px solid ${alpha(theme.palette.secondary.main, 0.3)}`,
          }}
        >
          <Typography variant="body2">{t('server.admin.need_token')}</Typography>
        </Alert>
      )}

      {loadStatus === 'forbidden' && (
        <Alert
          severity="warning"
          sx={{
            mt: 2,
            bgcolor: (theme) => alpha(theme.palette.warning.main, 0.1),
            border: (theme) => `1px solid ${alpha(theme.palette.warning.main, 0.3)}`,
          }}
        >
          <Typography variant="body2">{t('server.admin.forbidden')}</Typography>
        </Alert>
      )}

      {loadStatus === 'loading' && <LoadingState size={32} />}

      {loadStatus === 'error' && (
        <Alert
          severity="error"
          sx={{
            mt: 2,
            bgcolor: (theme) => alpha(theme.palette.error.main, 0.1),
            border: (theme) => `1px solid ${alpha(theme.palette.error.main, 0.3)}`,
          }}
          action={
            <Button
              color="inherit"
              size="small"
              startIcon={<RefreshIcon />}
              onClick={() => fetchApiKeys()}
            >
              {t('server.admin.retry')}
            </Button>
          }
        >
          <Typography variant="body2">{error}</Typography>
        </Alert>
      )}

      {loadStatus === 'loaded' && (
        <>
          <Box
            sx={{
              my: 3,
              p: 2,
              bgcolor: (theme) => alpha(theme.palette.text.primary, 0.03),
              borderRadius: 2,
              border: (theme) => `1px solid ${alpha(theme.palette.text.primary, 0.08)}`,
            }}
          >
            <Typography variant="subtitle2" gutterBottom>
              {t('server.admin.webapp_url')}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
              {t('server.admin.webapp_url_desc')}
            </Typography>
            <TextField
              value={webAppUrl}
              onChange={handleWebAppUrlChange}
              size="small"
              fullWidth
              variant="outlined"
              placeholder="https://nexumia.de"
            />
          </Box>

          {apiKeys.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
              {t('server.admin.no_keys')}
            </Typography>
          ) : (
            <ApiKeyTable
              apiKeys={apiKeys}
              onEdit={setEditKey}
              onDelete={(id) => setDeleteCandidate(apiKeys.find((k) => k.id === id) ?? null)}
              onCopyLink={copyLink}
              onShowQR={showQR}
            />
          )}
        </>
      )}

      <CreateKeyDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={createKey}
      />
      <EditKeyDialog keyData={editKey} onClose={() => setEditKey(null)} onSave={updateKey} />
      <DeleteKeyDialog
        keyData={deleteCandidate}
        onClose={() => setDeleteCandidate(null)}
        onDelete={deleteKey}
      />
      <QrCodeDialog
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        dataUrl={qrDataUrl}
        keyName={qrKeyName}
        fullLink={qrFullLink}
      />
    </Paper>
  );
};
