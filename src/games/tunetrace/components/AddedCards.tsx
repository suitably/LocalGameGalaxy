/**
 * The cards the user added, to be submitted for everyone [ID: GAME-TUNETRACE-ADDED-CARDS]
 */
import React, { useState } from 'react';
import {
  Button,
  Card,
  Dialog,
  List,
  ListItem,
  ListItemText,
  Stack,
  Typography,
} from '@mui/material';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { DialogTitleBar } from '../../../components/common/DialogTitleBar';
import { SETUP_CARD_PADDING } from '../../../modules/player-management';
import { sendAdditions } from '../logic/additionPr';
import { additionIssueUrls, filterCards } from '../logic/additions';
import { loadAdditions, markSent } from '../logic/library';
import type { DeckAdditions } from '../logic/types';
import { CollectionReport } from './CollectionReport';

const NONE: DeckAdditions[] = [];
const countOf = (additions: readonly DeckAdditions[]) =>
  additions.reduce((sum, { cards }) => sum + cards.length, 0);

const send = async (additions: readonly DeckAdditions[], token: string) => {
  const { url, cards } = await sendAdditions(additions, token);
  // They are submitted, also when the device cannot remember it.
  await markSent({ cards }, url).catch(() => {});
  return url;
};

/** Shows nothing without an added card. */
export const AddedCards: React.FC = () => {
  const { t } = useTranslation();
  const all = useLiveQuery(() => loadAdditions().catch(() => NONE), [], NONE);
  /** The cards when the dialog was opened: submitting them changes `all`. */
  const [submitting, setSubmitting] = useState<DeckAdditions[] | null>(null);
  const unsent = filterCards(all, ({ sent }) => !sent);
  /** Offered for good: the app does not ask GitHub whether the pull request was turned down. */
  const isAgain = submitting?.every(({ cards }) => cards.every(({ sent }) => sent));
  const submitLabel = isAgain ? 'games.tunetrace.added.again' : 'games.tunetrace.added.submit';
  const lastSent = all.flatMap(({ cards }) => cards).at(-1)?.sent;
  const close = () => setSubmitting(null);

  return (
    <>
      {all.length > 0 && (
        <Card variant="outlined" sx={{ p: SETUP_CARD_PADDING }}>
          <Typography variant="h6" component="h2">
            {t('games.tunetrace.added.title')}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {unsent.length
              ? t('games.tunetrace.added.unsent', { count: countOf(unsent) })
              : t('games.tunetrace.added.all_sent')}
          </Typography>
          {unsent.length > 0 && (
            <Button variant="outlined" fullWidth onClick={() => setSubmitting(unsent)}>
              {t('games.tunetrace.added.submit')}
            </Button>
          )}
          {!unsent.length && lastSent && (
            <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 1 }}>
              <Button href={lastSent} target="_blank" rel="noopener noreferrer">
                {t('games.tunetrace.report.view')}
              </Button>
              <Button onClick={() => setSubmitting(all)}>{t('games.tunetrace.added.again')}</Button>
            </Stack>
          )}
        </Card>
      )}
      {submitting && (
        <Dialog open onClose={close} maxWidth="sm" fullWidth>
          <DialogTitleBar title={t(submitLabel)} onClose={close} />
          <CollectionReport
            texts={{
              hint: t('games.tunetrace.added.hint'),
              hintKey: t('games.tunetrace.added.hint_key'),
              sent: t('games.tunetrace.added.sent'),
              nothing: isAgain
                ? t('games.tunetrace.added.nothing_again')
                : t('games.tunetrace.added.nothing'),
            }}
            onSend={(token) => send(submitting, token)}
            issueUrls={additionIssueUrls(submitting)}
            onClose={close}
          >
            <List dense disablePadding>
              {submitting.map(({ deck, name, cards }) => (
                <ListItem key={deck} disableGutters>
                  <ListItemText
                    primary={name}
                    secondary={t('games.tunetrace.added.cards', { count: cards.length })}
                  />
                </ListItem>
              ))}
            </List>
          </CollectionReport>
        </Dialog>
      )}
    </>
  );
};
