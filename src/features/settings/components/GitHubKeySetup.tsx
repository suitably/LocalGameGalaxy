import React from 'react';
import { Alert, Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { setGitHubUse, type GitHubUse } from '../../../lib/githubUses';
import { GitHubSettings } from './GitHubSettings';

interface GitHubKeySetupProps {
  /** The feature that needs the key; it is allowed once the user sets the key up here. */
  use: GitHubUse;
  /** Why the feature wants a key (translated by the caller). */
  hint: string;
  isOpen: boolean;
  onOpen: () => void;
  /** The key or what it is allowed for changed. */
  onChange: () => void;
}

/** Says that a feature needs a GitHub key and lets the user enter it on the spot. */
export const GitHubKeySetup: React.FC<GitHubKeySetupProps> = ({
  use,
  hint,
  isOpen,
  onOpen,
  onChange,
}) => {
  const { t } = useTranslation();
  if (isOpen) return <GitHubSettings autoFocusPat keyOnly onConfigChange={onChange} />;
  return (
    <Alert severity="info">
      <Typography variant="body2" sx={{ mb: 1 }}>
        {hint} {t('github.find_later')}
      </Typography>
      <Button
        size="small"
        variant="outlined"
        onClick={() => {
          setGitHubUse(use, true);
          onChange();
          onOpen();
        }}
      >
        {t('github.set_up')}
      </Button>
    </Alert>
  );
};
