/**
 * Guest: the host offers its library [ID: COMP-PARTY-LIBRARY-OFFER-NOTICE]
 *
 * Stays until answered. "Look" hands address and code to the guest's own host and opens the pull
 * page; nothing is copied before the guest picks it there.
 */
import React from 'react';
import { Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { NoticeShell } from '../../../components/common/NoticeShell';
import { companionErrorText } from '../../../lib/companion/companionErrorText';
import { settingsPath } from '../../../lib/settingsRoutes';
import { useLibraryOffer, type PartyRoomState } from '../../../modules/party';

export const PartyLibraryOfferNotice: React.FC<{ room: PartyRoomState }> = ({ room }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { received, look, dismiss } = useLibraryOffer(room.roomId);
  if (!received) return null;

  const { state, failure } = received;
  const over = state === 'withdrawn' || state === 'codeExpired';
  const name = room.players.find((p) => p.id === received.hostId)?.name ?? '';
  const open = async () => {
    if (await look()) {
      navigate(settingsPath({ kind: 'app', section: 'connectivity', highlight: 'library-share' }));
    }
  };

  let problem = '';
  if (over) problem = t(`party.libraryOffer.${state}`);
  else if (failure?.why === 'other') problem = companionErrorText(t, failure.error);
  else if (failure) problem = t(`party.libraryOffer.${failure.why}`);

  return (
    <NoticeShell
      title={t('party.libraryOffer.title', { name })}
      actions={
        over ? (
          <Button size="small" variant="contained" onClick={dismiss}>
            {t('party.libraryOffer.ok')}
          </Button>
        ) : (
          <>
            <Button size="small" onClick={dismiss} disabled={state === 'connecting'}>
              {t('party.libraryOffer.notNow')}
            </Button>
            <Button
              size="small"
              variant="contained"
              onClick={() => void open()}
              disabled={state === 'connecting'}
            >
              {t(
                state === 'connecting'
                  ? 'party.libraryOffer.connecting'
                  : failure
                    ? 'party.libraryOffer.retry'
                    : 'party.libraryOffer.look',
              )}
            </Button>
          </>
        )
      }
    >
      <Typography variant="body2" color={problem ? 'error' : 'text.secondary'}>
        {problem || t('party.libraryOffer.body')}
      </Typography>
    </NoticeShell>
  );
};
