import React from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  TextField,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMoreRounded';
import { useTranslation } from 'react-i18next';
import { CloudflareWorkerGuideAccordion } from './CloudflareWorkerGuideAccordion';
import { PushRelaySettings } from './PushRelaySettings';

interface NotificationServerSettingsProps {
  ntfyServerUrl: string;
  onNtfyServerUrlChange: (url: string) => void;
}

/**
 * The servers messages go through, for people who run their own: collapsed, because it works as
 * it is (like the network settings, #1380).
 */
export const NotificationServerSettings: React.FC<NotificationServerSettingsProps> = ({
  ntfyServerUrl,
  onNtfyServerUrlChange,
}) => {
  const { t } = useTranslation();
  return (
    <Accordion
      disableGutters
      variant="outlined"
      slotProps={{ transition: { unmountOnExit: true } }}
      sx={{
        // MUI rounds only the outer corners of a group of accordions.
        '&, &:first-of-type, &:last-of-type': { borderRadius: 2 },
        bgcolor: 'transparent',
        '&:before': { display: 'none' },
      }}
    >
      <AccordionSummary
        expandIcon={<ExpandMoreIcon />}
        aria-controls="settings-push-servers-content"
        id="settings-push-servers-header"
      >
        <Box>
          <Typography variant="subtitle1" fontWeight={700}>
            {t('settings.notify_servers_title')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('settings.notify_servers_desc')}
          </Typography>
        </Box>
      </AccordionSummary>
      <AccordionDetails sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, pt: 1 }}>
        <TextField
          size="small"
          fullWidth
          value={ntfyServerUrl}
          onChange={(e) => onNtfyServerUrlChange(e.target.value)}
          placeholder="https://ntfy.sh"
          label={t('settings.ntfy_server_label')}
        />
        <PushRelaySettings />
        <CloudflareWorkerGuideAccordion />
      </AccordionDetails>
    </Accordion>
  );
};
