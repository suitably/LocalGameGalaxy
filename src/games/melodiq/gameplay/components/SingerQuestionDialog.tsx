import React, { useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material';
import MicIcon from '@mui/icons-material/MicRounded';
import SmartphoneIcon from '@mui/icons-material/SmartphoneRounded';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../../../hooks/notifyContextCore';
import { TOUCH_TARGET } from '../../../../lib/touchTarget';
import type { MicrophoneResult } from '../../hooks/useSingerSetup';
import type { SingerQuestion } from '../hooks/useSingerQuestion';

const FAILURE_TEXT: Record<Exclude<MicrophoneResult, 'on'>, string> = {
  denied: 'melodiq.singer_question.mic_denied',
  unavailable: 'melodiq.singer_question.mic_unavailable',
};

const buttonSx = { minHeight: TOUCH_TARGET } as const;

/** "Who sings?": asked before a song nobody would be scored in, and again on request (#1285). */
export const SingerQuestionDialog: React.FC<{ question: SingerQuestion }> = ({ question }) => {
  const { t } = useTranslation();
  const notify = useNotify();
  const [isBusy, setIsBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { isOpen, isFinished } = question;

  const singHere = async () => {
    setIsBusy(true);
    setFailure(null);
    const result = await question.chooseMicrophone();
    setIsBusy(false);
    if (result !== 'on') setFailure(t(FAILURE_TEXT[result]));
    else if (isFinished) notify(t('melodiq.singer_question.mic_on_next_song'), 'success');
  };

  return (
    <Dialog
      open={isOpen}
      onClose={question.dismiss}
      // Above the session layer, like the YouTube question
      sx={{ zIndex: 1400 }}
      maxWidth="xs"
      fullWidth
    >
      <DialogTitle>{t('melodiq.singer_question.title')}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mb: 2 }}>
          {t('melodiq.singer_question.body')}
        </Typography>
        {failure && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {failure}
          </Alert>
        )}
        <Stack spacing={1.5}>
          <Button
            variant="contained"
            startIcon={<MicIcon />}
            loading={isBusy}
            loadingPosition="start"
            onClick={() => void singHere()}
            sx={buttonSx}
          >
            {t('melodiq.singer_question.this_device')}
          </Button>
          <Button
            variant="outlined"
            startIcon={<SmartphoneIcon />}
            onClick={question.choosePhones}
            sx={buttonSx}
          >
            {t('common.a11y.connect_phones')}
          </Button>
          <Button onClick={isFinished ? question.dismiss : question.chooseLyrics} sx={buttonSx}>
            {t(isFinished ? 'common.cancel' : 'melodiq.singer_question.lyrics_only')}
          </Button>
        </Stack>
      </DialogContent>
    </Dialog>
  );
};
