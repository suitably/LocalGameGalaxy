import React, { useState } from 'react';
import { alpha, Alert, Box, Typography } from '@mui/material';
import VpnKeyRoundedIcon from '@mui/icons-material/VpnKeyRounded';
import { useTranslation } from 'react-i18next';
import { GitHubSettings } from './GitHubSettings';
import { hasGitHubPAT } from '../../../lib/github';

/** Integrations page: the optional GitHub token, with the reason when a feature sent the user here for it. */
export const IntegrationsSettings: React.FC<{ highlightPat?: boolean }> = ({ highlightPat }) => {
  const { t } = useTranslation();
  // Not on every change: leaving the token field for a button must not move that button (#2493).
  const [hasToken, setHasToken] = useState(hasGitHubPAT);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      {highlightPat && !hasToken && (
        <Alert
          severity="warning"
          icon={<VpnKeyRoundedIcon fontSize="inherit" />}
          sx={{
            bgcolor: (theme) => alpha(theme.palette.warning.main, 0.15),
            color: 'text.primary',
            border: (theme) => `1px solid ${alpha(theme.palette.warning.main, 0.4)}`,
            '& .MuiAlert-icon': { color: 'warning.main' },
            borderRadius: 3,
          }}
        >
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>
            {t('settings.github_missing_title')}
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {t('settings.github_missing_desc')}
          </Typography>
        </Alert>
      )}
      <GitHubSettings
        autoFocusPat={highlightPat}
        onTokenSettled={() => setHasToken(hasGitHubPAT())}
      />
    </Box>
  );
};
