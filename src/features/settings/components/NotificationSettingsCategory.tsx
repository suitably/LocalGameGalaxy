import React from 'react';
import { Box, Typography, Paper } from '@mui/material';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActiveRounded';
import { useTranslation } from 'react-i18next';
import { NotificationSettings } from '../../../components/push/NotificationSettings';
import { settingsCardSx } from '../../../components/settings/settingsStyles';
import { useIsDesktop } from '../../../hooks/useBreakpoint';

export const NotificationSettingsCategory: React.FC = () => {
  const { t } = useTranslation();
  // Below this width the page stands alone and the header has its title (`Settings`)
  const besideList = useIsDesktop();

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      {/* Header / Intro */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        {besideList && <NotificationsActiveIcon color="primary" sx={{ fontSize: 32 }} />}
        <Box>
          {besideList && (
            <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
              {t('settings.notifications_title')}
            </Typography>
          )}
          <Typography variant="body2" color="text.secondary">
            {t('settings.notifications_desc')}
          </Typography>
        </Box>
      </Box>

      {/* Main Notifications Card */}
      <Paper id="settings-section-notifications" sx={settingsCardSx}>
        <NotificationSettings />
      </Paper>
    </Box>
  );
};
