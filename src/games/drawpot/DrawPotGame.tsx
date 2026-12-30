/**
 * Draw pot home: `games/drawpot` [ID: DRAWPOT-HOME]
 *
 * Start a new pot, reopen pots this device hosts, and see every result this device drew.
 */
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Stack, Typography } from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import { useTranslation } from 'react-i18next';
import { usePageTitle } from '../../context/titleContextCore';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { GameHelp } from '../../components/common/GameHelp';
import { GameLayout } from '../../components/Layout/GameLayout';
import { useNotify } from '../../hooks/notifyContextCore';
import {
  isResetByHost,
  loadHistory,
  loadHosted,
  removeHistory,
  removeHosted,
  type HostedPot,
  type PotHistory,
} from './logic/localStore';
import { PotList } from './components/PotList';
import { RemoveHostedDialog } from './components/RemoveHostedDialog';
import { backendFromServer, DrawPotApiError, potPath } from './logic/api';
import { deletePot } from './logic/deletePot';

/** The paths name an entry too: the same pot id on two servers is two pots. */
const hostedPath = (p: HostedPot) => potPath('admin', p.id, p.server);
const historyPath = (h: PotHistory) => potPath('p', h.potId, h.server);

export const DrawPotGame: React.FC = () => {
  const { t, i18n } = useTranslation();
  usePageTitle(t('games.drawpot.title'));
  const navigate = useNavigate();
  const [hosted, setHosted] = useState(loadHosted);
  const [history, setHistory] = useState(loadHistory);
  const [removingPot, setRemovingPot] = useState<HostedPot | null>(null);
  const [removingDraws, setRemovingDraws] = useState<PotHistory | null>(null);
  const notify = useNotify();
  const [now] = useState(Date.now);
  const fmt = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' });

  async function deleteHosted(pot: HostedPot) {
    try {
      setHosted(await deletePot(backendFromServer(pot.server), pot.id, pot.adminKey));
      notify(t('drawpot.home.deleted', { title: pot.title }), 'success');
    } catch (e) {
      const code = e instanceof DrawPotApiError ? e.code : 'network';
      notify(t(`drawpot.errors.${code}`, { defaultValue: t('drawpot.errors.network') }), 'error');
    }
  }

  return (
    <GameLayout maxWidth="sm">
      <GameHelp i18nKey="games.drawpot.help" />
      <Stack spacing={3}>
        <Stack spacing={1}>
          <Typography color="text.secondary">{t('drawpot.home.intro')}</Typography>
        </Stack>
        <Button
          size="large"
          variant="contained"
          startIcon={<AddRoundedIcon />}
          onClick={() => navigate('/games/drawpot/new')}
          sx={{ py: 1.5, fontWeight: 800, borderRadius: 3 }}
        >
          {t('drawpot.home.create')}
        </Button>
        <PotList
          title={t('drawpot.home.hosted')}
          empty={t('drawpot.home.hostedEmpty')}
          items={hosted.map((p) => ({
            id: hostedPath(p),
            primary: p.title,
            secondary: t('drawpot.home.hostedMeta', {
              date: fmt.format(p.createdAt),
              expires: fmt.format(p.expiresAt),
            }),
            expired: p.expiresAt < now,
          }))}
          onOpen={(path) => navigate(path)}
          onRemove={(path) => setRemovingPot(hosted.find((p) => hostedPath(p) === path) ?? null)}
          removeLabel={t('drawpot.home.forgetHosted')}
        />
        <PotList
          title={t('drawpot.home.history')}
          empty={t('drawpot.home.historyEmpty')}
          items={history.map((h) => ({
            id: historyPath(h),
            primary: h.title,
            secondary: isResetByHost(h)
              ? t('drawpot.participant.resetByHost')
              : h.draws.map((d) => d.label).join(', '),
            expired: false,
          }))}
          onOpen={(path) => navigate(path)}
          onRemove={(path) =>
            setRemovingDraws(history.find((h) => historyPath(h) === path) ?? null)
          }
          removeLabel={t('drawpot.home.forgetHistory')}
        />
      </Stack>
      {removingPot && (
        <RemoveHostedDialog
          pot={removingPot}
          expired={removingPot.expiresAt < now}
          expires={fmt.format(removingPot.expiresAt)}
          onCancel={() => setRemovingPot(null)}
          onRemove={() => {
            setHosted(removeHosted(removingPot.id, removingPot.server));
            setRemovingPot(null);
          }}
          onDelete={() => {
            void deleteHosted(removingPot);
            setRemovingPot(null);
          }}
        />
      )}
      <ConfirmDialog
        open={removingDraws !== null}
        title={t('drawpot.home.forgetHistory')}
        message={t('drawpot.home.forgetMessage')}
        confirmText={t('drawpot.home.forgetHistory')}
        confirmColor="error"
        onCancel={() => setRemovingDraws(null)}
        onConfirm={() => {
          if (removingDraws) setHistory(removeHistory(removingDraws.potId, removingDraws.server));
          setRemovingDraws(null);
        }}
      />
    </GameLayout>
  );
};
