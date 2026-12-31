import React from 'react';
import { Alert, Box, Button, TextField, Typography } from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopyRounded';
import CheckIcon from '@mui/icons-material/CheckRounded';
import DownloadIcon from '@mui/icons-material/DownloadRounded';
import LinkIcon from '@mui/icons-material/LinkRounded';
import { useTranslation } from 'react-i18next';
import { ComposeOptionsForm } from './compose/ComposeOptionsForm';
import { useComposeGenerator } from './compose/useComposeGenerator';
import { CommandBox } from './CommandBox';
import { ReplaceConnectionDialog } from './ReplaceConnectionDialog';
import { SetupSteps } from './SetupSteps';

/** Docker setup: pick services, ports and folders, get the compose file, connect this device. */
export const SetupDockerSteps: React.FC<{ token: string }> = ({ token }) => {
  const { t } = useTranslation();
  const state = useComposeGenerator(token);

  const composeFile = (
    <>
      <ComposeOptionsForm state={state} />
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1 }}>
        <Typography
          variant="caption"
          sx={{ fontFamily: 'monospace', color: 'text.secondary', flex: { xs: '1 0 100%', sm: 1 } }}
        >
          docker-compose.yml
        </Typography>
        <Button
          variant="outlined"
          color={state.copied ? 'success' : 'primary'}
          startIcon={state.copied ? <CheckIcon /> : <ContentCopyIcon />}
          onClick={state.copy}
          sx={{ minHeight: 48 }}
        >
          {t(state.copied ? 'server.setup.copied' : 'server.setup.copy')}
        </Button>
        <Button
          variant="contained"
          startIcon={<DownloadIcon />}
          onClick={state.download}
          sx={{ minHeight: 48 }}
        >
          {t('settings.compose_download')}
        </Button>
      </Box>
      <TextField
        multiline
        fullWidth
        rows={10}
        value={state.yaml}
        slotProps={{
          input: {
            readOnly: true,
            sx: {
              fontFamily: 'monospace',
              fontSize: '0.75rem',
              borderRadius: 2,
              '& textarea': { whiteSpace: 'pre', overflowX: 'auto' },
            },
          },
          htmlInput: { 'aria-label': 'docker-compose.yml' },
        }}
      />
    </>
  );

  return (
    <SetupSteps
      get={{ text: t('settings.compose_generator_desc'), content: composeFile }}
      start={{
        text: t('settings.compose_run_hint'),
        content: <CommandBox text="docker compose up -d" />,
      }}
      pair={{
        text: t('server.setup.docker.pair'),
        content: (state.companion || state.options.signaling) && (
          <>
            <Button
              variant="outlined"
              startIcon={state.applied ? <CheckIcon /> : <LinkIcon />}
              color={state.applied ? 'success' : 'primary'}
              onClick={state.applyToThisDevice}
              sx={{ minHeight: 48 }}
            >
              {t('settings.compose_apply')}
            </Button>
            {state.applied && (
              <Alert severity="success" sx={{ mt: 1.5 }}>
                {t('settings.compose_applied')}
              </Alert>
            )}
            <ReplaceConnectionDialog guard={state.replace} />
          </>
        ),
      }}
    />
  );
};
