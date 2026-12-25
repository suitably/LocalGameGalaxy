import React from 'react';
import { Box, Button } from '@mui/material';
import FeedbackIcon from '@mui/icons-material/FeedbackRounded';
import { useTranslation } from 'react-i18next';
import { SettingsSection } from '../../../components/settings';
import { openFeedback } from '../../../lib/feedbackDialog';
import { PrivacyNoticeLink } from './PrivacyNoticeLink';
import { SourceCodeLink } from './SourceCodeLink';
import { WhatsNewLink } from './WhatsNewLink';

/** About page: What's New, privacy notice, source code and "Report a problem". */
export const AboutSettings: React.FC = () => {
  const { t } = useTranslation();

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <WhatsNewLink />
      <PrivacyNoticeLink />
      <SourceCodeLink />
      <SettingsSection
        id="feedback"
        title={t('feedback.title')}
        description={t('feedback.desc')}
        icon={<FeedbackIcon color="primary" />}
      >
        <Button variant="outlined" startIcon={<FeedbackIcon />} onClick={openFeedback}>
          {t('feedback.title')}
        </Button>
      </SettingsSection>
    </Box>
  );
};
