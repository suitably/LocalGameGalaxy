/**
 * Host: take over the previous host's song queue [ID: COMP-MELODIQ-QUEUE-CARRY] (#1241)
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { useRouteActive } from '../../../context/routeActiveContext';
import { useQueueCarry } from '../hooks/useQueueCarry';

export const QueueCarryOffer: React.FC = () => {
  const { t } = useTranslation();
  // The page stays mounted while others are open; the question waits for Melodiq itself.
  const active = useRouteActive();
  const { offer, take, discard, later } = useQueueCarry();
  if (!offer) return null;
  const { matched, missing } = offer;
  const none = matched.length === 0;

  return (
    <ConfirmDialog
      open={active}
      title={t('games.melodiq.queue_carry.title')}
      message={[
        none
          ? t('games.melodiq.queue_carry.none', { count: missing })
          : t('games.melodiq.queue_carry.message', { count: matched.length }),
        !none && missing > 0 ? t('games.melodiq.queue_carry.missing', { count: missing }) : null,
        t('games.melodiq.queue_carry.stays'),
      ]
        .filter(Boolean)
        .join(' ')}
      confirmText={t(none ? 'games.melodiq.queue_carry.later' : 'games.melodiq.queue_carry.take')}
      cancelText={t('games.melodiq.queue_carry.discard')}
      onConfirm={none ? later : take}
      onCancel={discard}
      // A tap beside the dialog must not throw the queue away
      onDismiss={later}
    />
  );
};
