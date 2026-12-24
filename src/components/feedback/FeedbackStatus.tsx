import React from 'react';
import { Alert, Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { ReportStatus } from './useFeedbackReport';

/** What became of the report: sent, not sent, or handed over to GitHub's form. */
export const FeedbackStatus: React.FC<{ status: ReportStatus }> = ({ status }) => {
  const { t } = useTranslation();
  switch (status.type) {
    case 'writing':
    case 'sending':
      return null;
    case 'sent':
      return (
        <Alert severity="success">
          {t('feedback.sent')}
          {status.issueUrl && (
            <Button
              size="small"
              color="inherit"
              href={status.issueUrl}
              target="_blank"
              rel="noopener noreferrer"
              sx={{ display: 'flex', width: 'fit-content', mt: 0.5 }}
            >
              {t('feedback.view_issue')}
            </Button>
          )}
        </Alert>
      );
    case 'failed':
      return (
        <Alert severity="error">
          {t('feedback.send_failed')}
          {status.detail && (
            <Typography variant="caption" component="div" sx={{ overflowWrap: 'anywhere' }}>
              {status.detail}
            </Typography>
          )}
        </Alert>
      );
    case 'opened':
      return (
        <Alert severity={status.rest === 'not_copied' ? 'warning' : 'info'}>
          {t(status.rest ? `feedback.opened_${status.rest}` : 'feedback.opened')}
        </Alert>
      );
  }
};
