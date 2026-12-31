/**
 * Hands songs on to everyone: as a pull request to the deck collection with the user's GitHub
 * key, or as a filled-in issue without one [ID: GAME-TUNETRACE-COLLECTION-REPORT]
 */
import React, { useState } from 'react';
import { Alert, Button, DialogActions, DialogContent, Stack, Typography } from '@mui/material';
import GitHubIcon from '@mui/icons-material/GitHub';
import { useTranslation } from 'react-i18next';
import { GitHubKeySetup } from '../../../features/settings/components/GitHubKeySetup';
import { hasGitHubPAT, resolveGitHubConfig } from '../../../lib/github';
import { githubErrorText } from '../../../lib/githubErrorText';
import {
  forkFailureOf,
  NothingToChangeError,
  OutdatedPullRequestError,
} from '../../../lib/githubForkPr';

type Sending =
  | { step: 'ready' }
  | { step: 'sending' }
  | { step: 'sent'; url: string }
  | { step: 'failed'; reason: string };

interface CollectionReportProps {
  /** What it is about, above the rest. */
  children: React.ReactNode;
  texts: Record<'hint' | 'hintKey' | 'sent' | 'nothing', string>;
  /** Opens the pull request and resolves with its address. */
  onSend: (token: string) => Promise<string>;
  /** The filled-in issues that hold the same together. */
  issueUrls: readonly string[];
  onClose: () => void;
}

export const CollectionReport: React.FC<CollectionReportProps> = ({
  children,
  texts,
  onSend,
  issueUrls,
  onClose,
}) => {
  const { t } = useTranslation();
  const [hasKey, setHasKey] = useState(() => hasGitHubPAT('songs'));
  const [settingUp, setSettingUp] = useState(false);
  const [sending, setSending] = useState<Sending>({ step: 'ready' });

  const checkKey = () => {
    setSettingUp(true);
    setSending({ step: 'ready' });
  };

  const send = async () => {
    const { config } = resolveGitHubConfig('songs');
    if (!config) return;
    setSettingUp(false);
    setSending({ step: 'sending' });
    try {
      setSending({ step: 'sent', url: await onSend(config.token) });
    } catch (error) {
      const reason =
        error instanceof NothingToChangeError
          ? texts.nothing
          : t('games.tunetrace.report.failed', {
              reason:
                error instanceof OutdatedPullRequestError
                  ? t('games.tunetrace.report.outdated', { error: error.message })
                  : githubErrorText(t, forkFailureOf(error)),
            });
      setSending({ step: 'failed', reason });
    }
  };

  const offersIssue = !hasKey || sending.step === 'failed';
  const issueButtons = issueUrls.map((url, i) => (
    <Button
      key={url}
      variant={hasKey ? 'text' : 'contained'}
      href={url}
      target="_blank"
      rel="noopener noreferrer"
    >
      {issueUrls.length > 1
        ? t('games.tunetrace.report.issue_part', { part: i + 1, parts: issueUrls.length })
        : t('games.tunetrace.report.issue')}
    </Button>
  ));

  return (
    <>
      <DialogContent dividers>
        <Stack spacing={2}>
          {children}
          {sending.step === 'sent' && <Alert severity="success">{texts.sent}</Alert>}
          {/* Not above the key's form: its text changes with the key and would move the form's buttons. */}
          {sending.step !== 'sent' && !settingUp && (
            <Typography>{hasKey ? texts.hintKey : texts.hint}</Typography>
          )}
          {/* For the same reason these stay while the form is open. */}
          {sending.step !== 'sent' &&
            (offersIssue || settingUp) &&
            issueUrls.length > 1 &&
            issueButtons}
          {(!hasKey || settingUp) && (
            <GitHubKeySetup
              use="songs"
              hint={t('games.tunetrace.report.key_hint')}
              isOpen={settingUp}
              onOpen={() => setSettingUp(true)}
              onChange={() => setHasKey(hasGitHubPAT('songs'))}
            />
          )}
          {sending.step === 'failed' && (
            <Alert severity="error">
              <Typography variant="body2" sx={{ mb: 1 }}>
                {sending.reason}
              </Typography>
              <Button size="small" variant="outlined" onClick={checkKey}>
                {t('games.tunetrace.report.check_key')}
              </Button>
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onClose}>{t('games.tunetrace.correct.done')}</Button>
        {sending.step === 'sent' ? (
          <Button variant="contained" href={sending.url} target="_blank" rel="noopener noreferrer">
            {t('games.tunetrace.report.view')}
          </Button>
        ) : (
          <>
            {offersIssue && issueUrls.length === 1 && issueButtons}
            {hasKey && (
              <Button
                variant="contained"
                startIcon={<GitHubIcon />}
                loading={sending.step === 'sending'}
                loadingPosition="start"
                onClick={() => void send()}
              >
                {t('games.tunetrace.report.send')}
              </Button>
            )}
          </>
        )}
      </DialogActions>
    </>
  );
};
