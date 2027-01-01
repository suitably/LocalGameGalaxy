/**
 * Decks of the online collection to tick, by country [ID: GAME-TUNETRACE-DECK-CHOICE]
 */
import React from 'react';
import { Checkbox, FormControlLabel, FormGroup, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { groupByRegion, toggleDecks } from '../logic/deckChoice';
import type { DeckOffer } from '../logic/types';
import { TickAllBox } from './TickAllBox';

interface DeckChoiceListProps {
  offers: readonly DeckOffer[];
  ownRegion: string;
  present: ReadonlySet<string>;
  chosen: ReadonlySet<string>;
  onChange: (chosen: Set<string>) => void;
}

export const DeckChoiceList: React.FC<DeckChoiceListProps> = ({
  offers,
  ownRegion,
  present,
  chosen,
  onChange,
}) => {
  const { t, i18n } = useTranslation();
  const regionName = (region: string) =>
    region.length === 2
      ? new Intl.DisplayNames(i18n.language, { type: 'region' }).of(region.toUpperCase())
      : t('games.tunetrace.load.nordics');

  const renderAllBox = (label: string | undefined, decks: readonly DeckOffer[]) => (
    <TickAllBox label={label} ids={decks.map(({ id }) => id)} chosen={chosen} onChange={onChange} />
  );

  return (
    <Stack spacing={2}>
      {/* The groups keep the margin of their labels, which Stack would reset. */}
      <FormGroup>{renderAllBox(t('games.tunetrace.load.all'), offers)}</FormGroup>
      {groupByRegion(offers, ownRegion).map((group) => (
        <FormGroup key={group.region} role="group" aria-label={regionName(group.region)}>
          {renderAllBox(regionName(group.region), group.offers)}
          <FormGroup sx={{ pl: 4 }}>
            {group.offers.map(({ id, name }) => (
              <FormControlLabel
                key={id}
                control={
                  <Checkbox
                    checked={chosen.has(id)}
                    onChange={(_, on) => onChange(toggleDecks(chosen, [id], on))}
                  />
                }
                label={
                  <>
                    {name}
                    {present.has(id) && (
                      <Typography variant="body2" color="text.secondary">
                        {t('games.tunetrace.load.present')}
                      </Typography>
                    )}
                  </>
                }
              />
            ))}
          </FormGroup>
        </FormGroup>
      ))}
    </Stack>
  );
};
