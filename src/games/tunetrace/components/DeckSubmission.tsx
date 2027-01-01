/**
 * All changes of a deck, to be submitted for everyone together [ID: GAME-TUNETRACE-DECK-SUBMISSION]
 */
import React, { useMemo, useState } from 'react';
import { Button, Card, Dialog, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DialogTitleBar } from '../../../components/common/DialogTitleBar';
import { SETUP_CARD_PADDING } from '../../../modules/player-management';
import { sendChanges } from '../logic/changePr';
import { allChanges, changeIssueUrls, unsentChanges } from '../logic/changes';
import { markSent } from '../logic/library';
import type { Deck, DeckChanges } from '../logic/types';
import { ChangeSummary } from './ChangeSummary';
import { CollectionReport } from './CollectionReport';

interface DeckSubmissionProps {
  changes: DeckChanges;
  decks: readonly Deck[];
}

/** As it was when the dialog was opened: submitting changes both. */
type Snapshot = DeckSubmissionProps & { isAgain: boolean };

const SubmissionDialog: React.FC<Snapshot & { onClose: () => void }> = ({
  changes,
  decks,
  isAgain,
  onClose,
}) => {
  const { t } = useTranslation();
  const issueUrls = useMemo(() => changeIssueUrls(changes, decks), [changes, decks]);
  const send = async (token: string) => {
    const { url, changes: sent } = await sendChanges(changes, decks, token);
    // They are submitted, also when the device cannot remember it.
    await markSent(sent, url).catch(() => {});
    return url;
  };
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitleBar
        title={t(isAgain ? 'games.tunetrace.added.again' : 'games.tunetrace.added.submit')}
        onClose={onClose}
      />
      <CollectionReport
        texts={{
          hint: t('games.tunetrace.submit.hint'),
          hintKey: t('games.tunetrace.submit.hint_key'),
          sent: t('games.tunetrace.submit.sent'),
          nothing: t('games.tunetrace.submit.nothing'),
        }}
        onSend={send}
        issueUrls={issueUrls}
        onClose={onClose}
      >
        <ChangeSummary changes={changes} decks={decks} />
      </CollectionReport>
    </Dialog>
  );
};

/** Shows nothing without a change the collection can take. */
export const DeckSubmission: React.FC<DeckSubmissionProps> = ({ changes, decks }) => {
  const { t } = useTranslation();
  const [submitting, setSubmitting] = useState<Snapshot | null>(null);
  const all = allChanges(changes);
  const unsent = unsentChanges(changes);
  const count = all.filter(({ sent }) => !sent).length;
  const pulls = [...new Set(all.flatMap(({ sent }) => sent ?? []))];

  return (
    <>
      {all.length > 0 && (
        <Card variant="outlined" sx={{ p: SETUP_CARD_PADDING }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {count
              ? t('games.tunetrace.submit.unsent', { count })
              : t('games.tunetrace.submit.all_sent')}
          </Typography>
          <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 1 }}>
            {count > 0 && (
              <Button
                variant="outlined"
                fullWidth
                onClick={() => setSubmitting({ changes: unsent, decks, isAgain: false })}
              >
                {t('games.tunetrace.added.submit')}
              </Button>
            )}
            {pulls.map((url) => (
              <Button key={url} href={url} target="_blank" rel="noopener noreferrer">
                {pulls.length > 1
                  ? t('games.tunetrace.submit.view', { number: url.split('/').at(-1) })
                  : t('games.tunetrace.report.view')}
              </Button>
            ))}
            {/* Offered for good: the app does not ask GitHub whether it was turned down. */}
            {!count && (
              <Button onClick={() => setSubmitting({ changes, decks, isAgain: true })}>
                {t('games.tunetrace.added.again')}
              </Button>
            )}
          </Stack>
        </Card>
      )}
      {submitting && <SubmissionDialog {...submitting} onClose={() => setSubmitting(null)} />}
    </>
  );
};
