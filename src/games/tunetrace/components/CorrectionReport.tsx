/**
 * After a correction: hands it on to everyone, as a pull request with the user's GitHub key or as
 * a filled-in issue without one [ID: GAME-TUNETRACE-CORRECTION-REPORT]
 */
import React, { useState } from 'react';
import { Alert, Button, DialogActions, DialogContent, Stack, Typography } from '@mui/material';
import GitHubIcon from '@mui/icons-material/GitHub';
import { useTranslation } from 'react-i18next';
import { GitHubKeySetup } from '../../../features/settings/components/GitHubKeySetup';
import { hasGitHubPAT, resolveGitHubConfig } from '../../../lib/github';
import { githubErrorText } from '../../../lib/githubErrorText';
import { forkFailureOf, NothingToChangeError } from '../../../lib/githubForkPr';
import { sendCorrection } from '../logic/correctionPr';
import { reportUrl } from '../logic/corrections';
import type { Deck, Song } from '../logic/types';

type Sending =
  | { step: 'ready' }
  | { step: 'sending' }
  | { step: 'sent'; url: string }
  | { step: 'failed'; reason: string };

interface CorrectionReportProps {
  song: Song;
  decks: readonly Deck[];
  onClose: () => void;
}

export const CorrectionReport: React.FC<CorrectionReportProps> = ({ song, decks, onClose }) => {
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
      setSending({ step: 'sent', url: await sendCorrection(song, decks, config.token) });
    } catch (error) {
      const reason =
        error instanceof NothingToChangeError
          ? t('games.tunetrace.report.nothing')
          : t('games.tunetrace.report.failed', {
              reason: githubErrorText(t, forkFailureOf(error)),
            });
      setSending({ step: 'failed', reason });
    }
  };

  const issueButton = (
    <Button
      variant={hasKey ? 'text' : 'contained'}
      href={reportUrl(song, decks)}
      target="_blank"
      rel="noopener noreferrer"
    >
      {t('games.tunetrace.report.issue')}
    </Button>
  );

  return (
    <>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Alert severity="success">{t('games.tunetrace.correct.saved')}</Alert>
          {sending.step === 'sent' && (
            <Alert severity="success">{t('games.tunetrace.report.sent')}</Alert>
          )}
          {/* Not above the key's form: its text changes with the key and would move the form's buttons. */}
          {sending.step !== 'sent' && !settingUp && (
            <Typography>
              {t(hasKey ? 'games.tunetrace.report.hint_key' : 'games.tunetrace.report.hint')}
            </Typography>
          )}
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
            {(!hasKey || sending.step === 'failed') && issueButton}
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
