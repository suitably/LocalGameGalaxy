/**
 * Phone that became the party's host: offers to open Melodiq as host (#1241)
 * [ID: COMP-MELODIQ-PHONE-HOST-OFFER]
 */
import React, { useState } from 'react';
import { Alert, Button } from '@mui/material';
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

  const open = () => navigate(`/games/melodiq?room=${room}`);

  return (
    <>
      {declined && (
        <Alert
          severity="info"
          action={
            <Button color="inherit" size="small" onClick={open}>
              {t('games.melodiq.host_change.open')}
            </Button>
          }
        >
          {t('games.melodiq.host_change.title')}
        </Alert>
      )}
      <ConfirmDialog
        open={active && !declined}
        title={t('games.melodiq.host_change.title')}
        message={t('games.melodiq.host_change.message')}
        confirmText={t('games.melodiq.host_change.open')}
        cancelText={t('games.melodiq.host_change.later')}
        onConfirm={open}
        onCancel={() => setDeclined(true)}
      />
    </>
  );
};
