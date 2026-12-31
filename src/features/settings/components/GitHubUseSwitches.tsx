import React, { useState } from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SettingSwitch } from '../../../components/settings';
import { GITHUB_USES, isGitHubUseOn, setGitHubUse } from '../../../lib/githubUses';

/** What the app may do with the GitHub key, one switch per feature. */
export const GitHubUseSwitches: React.FC<{ onChange?: () => void }> = ({ onChange }) => {
  const { t } = useTranslation();
  const [on, setOn] = useState(() => new Set(GITHUB_USES.filter(isGitHubUseOn)));
  return (
    <Box>
      <Typography variant="subtitle2" component="h3">
        {t('github.uses')}
      </Typography>
      {GITHUB_USES.map((use) => (
        <SettingSwitch
          key={use}
          checked={on.has(use)}
          label={t(`github.use_${use}`)}
          description={t(`github.use_${use}_desc`)}
          onChange={(checked) => {
            setGitHubUse(use, checked);
            setOn(new Set(GITHUB_USES.filter(isGitHubUseOn)));
            onChange?.();
          }}
        />
      ))}
    </Box>
  );
};
