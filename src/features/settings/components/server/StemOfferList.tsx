import React from 'react';
import { Button, Chip, List, ListItem, ListItemText } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { PullItemState, StemOffer } from '../../../../lib/companion/libraryShareApi';
import { formatBytes } from '../../../../lib/companion/libraryShareLogic';
import { stemOfferName } from '../../../../lib/companion/stemOfferLogic';

interface StemOfferListProps {
  offers: StemOffer[];
  /** The copy job's items, by song id. */
  jobs: ReadonlyMap<string, PullItemState>;
  disabled: boolean;
  action: string;
  actionLabel: (name: string) => string;
  onPick: (offer: StemOffer) => void;
}

/** One row per song with its action. */
export const StemOfferList: React.FC<StemOfferListProps> = ({
  offers,
  jobs,
  disabled,
  action,
  actionLabel,
  onPick,
}) => {
  const { t, i18n } = useTranslation();
  return (
    <List dense sx={{ maxHeight: '14rem', overflowY: 'auto', mb: 1 }}>
      {offers.map((offer) => {
        const name = stemOfferName(offer);
        const job = jobs.get(offer.id);
        return (
          <ListItem key={offer.id} disableGutters sx={{ gap: 1 }}>
            <ListItemText
              primary={name}
              secondary={job?.error ?? formatBytes(offer.bytes, i18n.language)}
              slotProps={{ secondary: { color: job?.error ? 'error' : undefined } }}
              sx={{ overflowWrap: 'anywhere' }}
            />
            {job && <Chip size="small" label={t(`server.library_share.status.${job.status}`)} />}
            <Button
              size="small"
              variant="outlined"
              onClick={() => onPick(offer)}
              disabled={disabled}
              aria-label={actionLabel(name)}
              sx={{ flexShrink: 0 }}
            >
              {action}
            </Button>
          </ListItem>
        );
      })}
    </List>
  );
};
