import React from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Typography,
  TextField,
  Button,
  Chip,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMoreRounded';
import HubIcon from '@mui/icons-material/HubRounded';
import SyncRoundedIcon from '@mui/icons-material/SyncRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ErrorRoundedIcon from '@mui/icons-material/ErrorRounded';
import { useTranslation } from 'react-i18next';
import { SETUP_CARD_PADDING } from '../../../../lib/setupCard';
import { settingsChipWrapSx } from '../../../../components/settings/settingsStyles';
import { useSignalingTrackerState } from './useSignalingTrackerState';
import { DeviceTrackerSettings } from '../../../../components/connection/DeviceTrackerSettings';
import { StunServerSettings } from '../../../../components/connection/StunServerSettings';
import { InviteAddressField } from './InviteAddressField';
import { getSignalingUrl } from '../../../../lib/webrtc/signalingSettings';

const SignalingSettings: React.FC = () => {
  const { t } = useTranslation();
  const {
    customSignalingUrl,
    handleSignalingUrlChange,
    healthStatus,
    healthDetails,
    checkSignalingHealth,
    allTrackers,
    activeTrackerUrls,
    trackerUrls,
    toggleTrackerActive,
    addTrackerUrl,
    removeTrackerUrl,
    restoreDefaultTrackers,
  } = useSignalingTrackerState();

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <InviteAddressField />

      <Box>
        <Typography variant="subtitle2">{t('settings.signaling_title')}</Typography>
        <Typography variant="body2" color="text.secondary">
          {t('settings.signaling_desc')}
        </Typography>
      </Box>

      {/* Signaling Server URL & Connection Check */}
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <TextField
          size="small"
          fullWidth
          label={t('settings.signaling_url_label')}
          placeholder={getSignalingUrl() || 'ws://localhost:8000'}
          value={customSignalingUrl}
          onChange={(e) => handleSignalingUrlChange(e.target.value)}
          helperText={t('settings.signaling_url_hint')}
        />

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
          <Button
            variant="outlined"
            size="small"
            onClick={checkSignalingHealth}
            disabled={healthStatus === 'checking'}
            startIcon={<SyncRoundedIcon />}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            {t('settings.signaling_test')}
          </Button>

          {healthStatus === 'online' && (
            <Chip
              icon={<CheckCircleRoundedIcon />}
              label={healthDetails}
              color="success"
              size="small"
              variant="outlined"
              sx={settingsChipWrapSx}
            />
          )}
          {healthStatus === 'offline' && (
            <Chip
              icon={<ErrorRoundedIcon />}
              label={healthDetails}
              color="error"
              size="small"
              variant="outlined"
              sx={settingsChipWrapSx}
            />
          )}
          {(healthStatus === 'checking' || healthStatus === 'unused') && (
            <Typography variant="body2" color="text.secondary">
              {healthDetails}
            </Typography>
          )}
        </Box>
      </Box>

      {/* All Trackers & Fallbacks */}
      <Box sx={{ mt: 1 }}>
        <DeviceTrackerSettings
          allTrackers={allTrackers}
          activeTrackerUrls={activeTrackerUrls}
          trackerUrls={trackerUrls}
          toggleTrackerActive={toggleTrackerActive}
          addTrackerUrl={addTrackerUrl}
          removeTrackerUrl={removeTrackerUrl}
          restoreDefaultTrackers={restoreDefaultTrackers}
        />
        <Box sx={{ mt: 3 }}>
          <StunServerSettings />
        </Box>
      </Box>
    </Box>
  );
};

interface SignalingSettingsCardProps {
  /** Links that point at these settings open them at once. */
  defaultExpanded?: boolean;
}

/**
 * How devices find each other: collapsed, because it works as it is. The content mounts with the
 * first opening, so nothing is checked before.
 */
export const SignalingSettingsCard: React.FC<SignalingSettingsCardProps> = ({
  defaultExpanded,
}) => {
  const { t } = useTranslation();
  return (
    <Accordion
      id="settings-section-signaling"
      tabIndex={-1}
      defaultExpanded={defaultExpanded}
      disableGutters
      elevation={0}
      slotProps={{ transition: { unmountOnExit: true } }}
      sx={{
        border: 1,
        borderColor: 'divider',
        // MUI rounds only the outer corners of a group of accordions.
        '&, &:first-of-type, &:last-of-type': { borderRadius: 5 },
        overflow: 'hidden',
        '&:before': { display: 'none' },
      }}
    >
      <AccordionSummary
        expandIcon={<ExpandMoreIcon />}
        aria-controls="settings-network-content"
        id="settings-network-header"
        sx={{ px: SETUP_CARD_PADDING }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <HubIcon color="action" />
          <Box>
            <Typography variant="subtitle1" fontWeight={700}>
              {t('settings.network_title')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('settings.network_desc')}
            </Typography>
          </Box>
        </Box>
      </AccordionSummary>
      <AccordionDetails sx={{ px: SETUP_CARD_PADDING, pb: 3 }}>
        <SignalingSettings />
      </AccordionDetails>
    </Accordion>
  );
};
