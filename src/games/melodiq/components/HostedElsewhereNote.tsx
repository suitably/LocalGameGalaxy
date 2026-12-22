/**
 * Former host: the party named another host, so this page stopped serving phones (#1241)
 * [ID: COMP-MELODIQ-HOSTED-ELSEWHERE]
 */
import React from 'react';
import { Alert } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useHostSeat } from '../../../modules/party';
import { useHostRoom } from '../hooks/useHostRoom';

export const HostedElsewhereNote: React.FC = () => {
  const { t } = useTranslation();
  const seat = useHostSeat(useHostRoom());
  if (seat !== 'other') return null;
  return <Alert severity="warning">{t('games.melodiq.host_change.elsewhere')}</Alert>;
};
