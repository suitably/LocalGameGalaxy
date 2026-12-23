/**
 * Former host: the party named another host, so this page stopped serving phones (#1241)
 * [ID: COMP-MELODIQ-HOSTED-ELSEWHERE]
 */
import React from 'react';
import { Alert } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useWebRTC } from '../audio/webRTCContextCore';
import { useHostedElsewhere } from '../hooks/useHostRoom';

export const HostedElsewhereNote: React.FC = () => {
  const { t } = useTranslation();
  const { partyId } = useWebRTC();
  if (!useHostedElsewhere(partyId)) return null;
  return <Alert severity="warning">{t('games.melodiq.host_change.elsewhere')}</Alert>;
};
