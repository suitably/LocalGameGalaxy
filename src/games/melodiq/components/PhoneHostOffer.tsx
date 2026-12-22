/**
 * Phone that became the party's host: offers to open Melodiq as host (#1241)
 * [ID: COMP-MELODIQ-PHONE-HOST-OFFER]
 */
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { useRouteActive } from '../../../context/routeActiveContext';
import { useHostSeat } from '../../../modules/party';
import { usePartyRoomParam } from '../hooks/usePartyRoomParam';

export const PhoneHostOffer: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const active = useRouteActive();
  const room = usePartyRoomParam('party');
  const hosts = useHostSeat(room) === 'self';
  const [declined, setDeclined] = useState(false);
  if (!room || !hosts) return null;

  return (
    <ConfirmDialog
      open={active && !declined}
      title={t('games.melodiq.host_change.title')}
      message={t('games.melodiq.host_change.message')}
      confirmText={t('games.melodiq.host_change.open')}
      cancelText={t('games.melodiq.host_change.later')}
      onConfirm={() => navigate(`/games/melodiq?room=${room}`)}
      onCancel={() => setDeclined(true)}
    />
  );
};
