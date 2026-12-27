import React, { useState } from 'react';
import { Box, Button, Paper, Typography } from '@mui/material';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHighRounded';
import CheckCircleIcon from '@mui/icons-material/CheckCircleRounded';
import ContentCopyIcon from '@mui/icons-material/ContentCopyRounded';
import ErrorIcon from '@mui/icons-material/ErrorRounded';
import { useTranslation } from 'react-i18next';
import { useCopyConnectionLink } from './useCopyConnectionLink';
import {
  getHelperBaseUrl,
  getHelperToken,
  hasStoredServer,
} from '../../lib/companion/companionSettings';
import { buildSetupLink } from '../../lib/companion/setupLink';
import { settingsCardSx } from '../settings/settingsStyles';
import type { ServerStatus } from './hooks/useServerStatus';
import { ServerConnectForm } from './ServerConnectForm';
import { serverStatusText } from './serverStatusText';
import { ServerSetupDialog } from './setup/ServerSetupDialog';

const FORM_ID = 'server-connect-form';
const pillSx = { borderRadius: 999, px: 2.5, minHeight: 48 } as const;

const connectionLink = () =>
  buildSetupLink(window.location.origin, {
    serverUrl: getHelperBaseUrl(),
    token: getHelperToken(),
  });

interface ServerConnectionProps {
  status: ServerStatus;
  /** Ask the server again; called when the setup wizard closes, which may have started one. */
  onRecheck: () => void;
  /** Open the setup wizard at once (deep links such as Melodiq's "Set up server"). */
  openSetup?: boolean;
}

/**
 * The Nexumia server card [ID: COMP-SERVER-CONN]: one status line and the two ways to a server,
 * connecting to one that runs and setting one up. Red only for a server somebody set up.
 */
export const ServerConnection: React.FC<ServerConnectionProps> = ({
  status,
  onRecheck,
  openSetup,
}) => {
  const { t } = useTranslation();
  const copyConnectionLink = useCopyConnectionLink();
  const [setupOpen, setSetupOpen] = useState(Boolean(openSetup));
  // Until somebody opens or closes the form, it shows where there is something to correct.
  const [formToggled, setFormToggled] = useState<boolean | null>(null);
  const connected = status.kind === 'connected';
  const failed = status.kind === 'failed';
  const formOpen = formToggled ?? failed;
  // Nothing here yet: getting a server comes first, connecting is for one that already runs.
  const setupFirst = status.kind === 'none' && !formOpen;
  const knowsAddress = hasStoredServer() || status.kind === 'local';

  const closeSetup = () => {
    setSetupOpen(false);
    onRecheck();
  };

  return (
    <Paper id="settings-section-server-connection" tabIndex={-1} sx={settingsCardSx}>
      <Typography variant="h6">{t('server.title')}</Typography>
      <Box
        role="status"
        sx={{
          display: 'flex',
          gap: 1,
          mt: 0.5,
          overflowWrap: 'anywhere',
          color: failed ? 'error.main' : connected ? 'success.main' : 'text.primary',
        }}
      >
        {connected && <CheckCircleIcon fontSize="small" sx={{ mt: '2px' }} />}
        {failed && <ErrorIcon fontSize="small" sx={{ mt: '2px' }} />}
        <Typography>{serverStatusText(t, status)}</Typography>
      </Box>
      {!connected && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {t('server.desc')}
        </Typography>
      )}

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mt: 2 }}>
        <Button
          variant={connected || formOpen || setupFirst ? 'outlined' : 'contained'}
          aria-expanded={formOpen}
          aria-controls={formOpen ? FORM_ID : undefined}
          onClick={() => setFormToggled(!formOpen)}
          sx={pillSx}
        >
          {t(connected || failed ? 'server.connect.change' : 'server.connect.open')}
        </Button>
        {connected && getHelperToken() && (
          <Button
            variant="outlined"
            startIcon={<ContentCopyIcon />}
            onClick={() => void copyConnectionLink(connectionLink())}
            sx={pillSx}
          >
            {t('server.copy_link')}
          </Button>
        )}
        <Button
          variant={connected ? 'text' : setupFirst ? 'contained' : 'outlined'}
          startIcon={<AutoFixHighIcon />}
          onClick={() => setSetupOpen(true)}
          sx={pillSx}
        >
          {t(connected ? 'server.setup_button' : 'server.setup_new')}
        </Button>
      </Box>

      {formOpen && (
        <ServerConnectForm
          id={FORM_ID}
          prefillAddress={knowsAddress}
          onConnected={() => setFormToggled(null)}
        />
      )}
      <ServerSetupDialog open={setupOpen} onClose={closeSetup} />
    </Paper>
  );
};
