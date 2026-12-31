import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  alpha,
  Box,
  Button,
  TextField,
  Typography,
  Paper,
  IconButton,
  InputAdornment,
  Alert,
  CircularProgress,
} from '@mui/material';
import GitHubIcon from '@mui/icons-material/GitHub';
import VisibilityIcon from '@mui/icons-material/VisibilityRounded';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffRounded';
import OpenInNewIcon from '@mui/icons-material/OpenInNewRounded';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { testGitHubToken } from '../../../lib/github';
import { GitHubUseSwitches } from './GitHubUseSwitches';
import { githubErrorText } from '../../../lib/githubErrorText';
import { getPrefersReducedMotion } from '../../../hooks/usePrefersReducedMotion';
import { settingsCardSx } from '../../../components/settings/settingsStyles';

/**
 * GitHubSettings [ID: COMP-GITHUB-SETTINGS]
 *
 * Allows the user to configure direct GitHub integration via a Personal Access Token.
 * This enables feedback submission and GuessArt catalogue publishing without needing
 * the Nexumia Server as a proxy.
 */

interface GitHubSettingsProps {
  autoFocusPat?: boolean;
  onConfigChange?: () => void;
  /** Only when a button was used, never on leaving a field: is there a token, after a test a valid one? */
  onTokenSettled?: (hasToken: boolean) => void;
  /** Without the repository of feedback and word catalogue, for a dialog that only needs the key. */
  keyOnly?: boolean;
}

type TestStatus = 'idle' | 'testing' | 'success' | 'error';

const [DEFAULT_OWNER, DEFAULT_REPO] = ['suitably', 'LocalGameGalaxy'];
export const GitHubSettings: React.FC<GitHubSettingsProps> = ({
  autoFocusPat,
  onConfigChange,
  onTokenSettled,
  keyOnly = false,
}) => {
  const { t } = useTranslation();
  const [token, setToken] = useState(() => storage.get(STORAGE_KEYS.GITHUB_TOKEN));
  const [owner, setOwner] = useState(() => storage.get(STORAGE_KEYS.GITHUB_OWNER, DEFAULT_OWNER));
  const [repo, setRepo] = useState(() => storage.get(STORAGE_KEYS.GITHUB_REPO, DEFAULT_REPO));
  const [showToken, setShowToken] = useState(false);
  const [testStatus, setTestStatus] = useState<TestStatus>('idle');
  const [testMsg, setTestMsg] = useState('');
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (autoFocusPat && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.scrollIntoView({
        behavior: getPrefersReducedMotion() ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [autoFocusPat]);

  // trimmed; an emptied owner or repository means the default again
  const handleSave = () => {
    const next = {
      token: token.trim(),
      owner: owner.trim() || DEFAULT_OWNER,
      repo: repo.trim() || DEFAULT_REPO,
    };
    setToken(next.token);
    setOwner(next.owner);
    setRepo(next.repo);
    storage.set(STORAGE_KEYS.GITHUB_TOKEN, next.token);
    storage.set(STORAGE_KEYS.GITHUB_OWNER, next.owner);
    storage.set(STORAGE_KEYS.GITHUB_REPO, next.repo);
    onConfigChange?.();
    return next;
  };

  const handleTest = async () => {
    const saved = handleSave();
    if (!saved.token) {
      setTestStatus('error');
      setTestMsg(t('github.no_token'));
      onTokenSettled?.(false);
      return;
    }
    setTestStatus('testing');
    setTestMsg('');
    const result = await testGitHubToken(saved);
    if (result.valid) {
      setTestStatus('success');
      setTestMsg(t('github.test_success', { repo: result.repoName }));
      onTokenSettled?.(true);
    } else {
      setTestStatus('error');
      setTestMsg(githubErrorText(t, result));
    }
  };

  const handleClear = () => {
    setToken('');
    storage.remove(STORAGE_KEYS.GITHUB_TOKEN);
    // The repository is not shown there, so it stays.
    if (!keyOnly) {
      setOwner(DEFAULT_OWNER);
      setRepo(DEFAULT_REPO);
      storage.remove(STORAGE_KEYS.GITHUB_OWNER);
      storage.remove(STORAGE_KEYS.GITHUB_REPO);
    }
    setTestStatus('idle');
    setTestMsg('');
    onConfigChange?.();
    onTokenSettled?.(false);
  };

  return (
    <Paper id="settings-section-pat" tabIndex={-1} sx={settingsCardSx}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1.5 }}>
        <GitHubIcon />
        <Typography variant="h6">{t('github.title')}</Typography>
      </Box>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>
        {t('github.desc')}
      </Typography>
      <Box sx={{ mb: 2.5 }}>
        <Button
          variant="outlined"
          size="small"
          startIcon={<OpenInNewIcon fontSize="small" />}
          component="a"
          href="https://github.com/settings/tokens/new?description=Nexumia&scopes=public_repo"
          target="_blank"
          rel="noopener noreferrer"
          sx={{ textTransform: 'none' }}
        >
          {t('github.create_token_button')}
        </Button>
      </Box>

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <TextField
          id="github-pat-input"
          inputRef={inputRef}
          label={t('github.token_label')}
          variant="outlined"
          fullWidth
          value={token}
          onChange={(e) => setToken(e.target.value)}
          onBlur={handleSave}
          placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
          size="small"
          type={showToken ? 'text' : 'password'}
          slotProps={{
            input: {
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton
                    onClick={() => setShowToken((v) => !v)}
                    edge="end"
                    size="small"
                    aria-label={
                      showToken ? t('common.a11y.hide_password') : t('common.a11y.show_password')
                    }
                  >
                    {showToken ? (
                      <VisibilityOffIcon fontSize="small" />
                    ) : (
                      <VisibilityIcon fontSize="small" />
                    )}
                  </IconButton>
                </InputAdornment>
              ),
            },
          }}
        />

        <GitHubUseSwitches onChange={onConfigChange} />

        {!keyOnly && (
          <Box sx={{ display: 'flex', gap: 2 }}>
            <TextField
              label={t('github.owner')}
              variant="outlined"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              onBlur={handleSave}
              size="small"
              sx={{ flex: 1 }}
            />
            <TextField
              label={t('github.repo')}
              variant="outlined"
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
              onBlur={handleSave}
              size="small"
              sx={{ flex: 1 }}
            />
          </Box>
        )}

        {(testStatus === 'success' || testStatus === 'error') && (
          <Alert
            severity={testStatus}
            sx={{
              bgcolor: (theme) => alpha(theme.palette[testStatus].main, 0.15),
              color: 'text.primary',
              border: (theme) => `1px solid ${theme.palette[testStatus].main}`,
            }}
          >
            {testMsg}
          </Alert>
        )}

        <Box sx={{ display: 'flex', gap: 1.5 }}>
          <Button
            variant="contained"
            onClick={handleTest}
            disabled={testStatus === 'testing'}
            startIcon={
              testStatus === 'testing' ? (
                <CircularProgress size={16} color="inherit" />
              ) : (
                <GitHubIcon />
              )
            }
          >
            {t('github.test')}
          </Button>
          {token && (
            <Button variant="outlined" color="warning" onClick={handleClear}>
              {t('github.clear')}
            </Button>
          )}
        </Box>
      </Box>
    </Paper>
  );
};
