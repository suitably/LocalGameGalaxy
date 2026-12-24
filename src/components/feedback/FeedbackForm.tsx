import React from 'react';
import { Button, CircularProgress, Stack, TextField, Typography } from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNewRounded';
import { useTranslation } from 'react-i18next';
import { REPORT_KINDS, REPORT_TEXT_MAX, REPORT_TITLE_MAX } from '../../lib/feedbackReport';
import { SettingToggleGroup } from '../settings';
import { FeedbackStatus } from './FeedbackStatus';
import type { FeedbackReport } from './useFeedbackReport';

/** Show the counter only when the end of the text field comes near. */
const COUNTER_FROM = REPORT_TEXT_MAX - 500;

interface FeedbackFormProps {
  report: FeedbackReport;
  /** A host, the own token or a server can send the report; otherwise only GitHub's form. */
  canSend: boolean;
}

/** Kind, title and text of a report with its two ways out: "Send" and "Open on GitHub". */
export const FeedbackForm: React.FC<FeedbackFormProps> = ({ report, canSend }) => {
  const { t } = useTranslation();
  const { draft, edit, status, ready } = report;
  const sending = status.type === 'sending';
  if (status.type === 'sent') return <FeedbackStatus status={status} />;

  // After a failed attempt the form on GitHub is the way to go
  const sendFirst = canSend && status.type !== 'failed';
  return (
    <Stack
      component="form"
      spacing={2}
      onSubmit={(e: React.FormEvent) => {
        e.preventDefault();
        if (canSend && ready && !sending) void report.send();
      }}
    >
      <SettingToggleGroup
        ariaLabel={t('feedback.kind')}
        value={draft.kind}
        options={REPORT_KINDS.map((kind) => ({ value: kind, label: t(`feedback.kind_${kind}`) }))}
        onChange={(kind) => edit({ kind })}
      />
      <TextField
        label={t('feedback.title_label')}
        value={draft.title}
        onChange={(e) => edit({ title: e.target.value })}
        disabled={sending}
        required
        size="small"
        slotProps={{ htmlInput: { maxLength: REPORT_TITLE_MAX } }}
      />
      <TextField
        label={t(`feedback.text_${draft.kind}`)}
        value={draft.text}
        onChange={(e) => edit({ text: e.target.value })}
        disabled={sending}
        required
        multiline
        minRows={4}
        maxRows={6}
        size="small"
        helperText={
          draft.text.length > COUNTER_FROM ? `${draft.text.length} / ${REPORT_TEXT_MAX}` : undefined
        }
        slotProps={{ htmlInput: { maxLength: REPORT_TEXT_MAX } }}
      />
      <Typography variant="caption" color="text.secondary">
        {t('feedback.public_note')} {!canSend && t('feedback.github_note')}
      </Typography>

      <FeedbackStatus status={status} />

      {canSend && (
        <Button
          type="submit"
          variant={sendFirst ? 'contained' : 'outlined'}
          disabled={!ready || sending}
          startIcon={sending ? <CircularProgress size={16} color="inherit" /> : undefined}
        >
          {t(sending ? 'feedback.sending' : 'feedback.send')}
        </Button>
      )}
      <Button
        variant={sendFirst ? 'outlined' : 'contained'}
        disabled={!ready || sending}
        startIcon={<OpenInNewIcon />}
        href={report.formUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => void report.formOpened()}
      >
        {t('feedback.open_github')}
      </Button>
    </Stack>
  );
};
