import React from 'react';
import { Button } from '@mui/material';
import NewReleasesRoundedIcon from '@mui/icons-material/NewReleasesRounded';
import { useTranslation } from 'react-i18next';
import { SettingsSection } from '../../../components/settings';
import { openWhatsNew } from '../../../lib/whatsNew/openWhatsNew';

/** About page: installed version and what changed in the last releases. */
export const WhatsNewLink: React.FC = () => {
  const { t } = useTranslation();
  return (
    <SettingsSection
      id="whats-new"
      title={t('whats_new.title')}
      description={t('whats_new.settings_desc', { version: __APP_VERSION__ })}
      icon={<NewReleasesRoundedIcon color="primary" />}
    >
      <Button variant="outlined" startIcon={<NewReleasesRoundedIcon />} onClick={openWhatsNew}>
        {t('whats_new.title')}
      </Button>
    </SettingsSection>
  );
};
