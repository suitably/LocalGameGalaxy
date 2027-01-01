/**
 * A box that ticks several decks; half ticked while only some of them are [ID: GAME-TUNETRACE-TICK-ALL]
 */
import React from 'react';
import { Checkbox, FormControlLabel } from '@mui/material';
import { toggleDecks } from '../logic/deckChoice';

interface TickAllBoxProps {
  label: string | undefined;
  ids: readonly string[];
  chosen: ReadonlySet<string>;
  onChange: (chosen: Set<string>) => void;
}

export const TickAllBox: React.FC<TickAllBoxProps> = ({ label, ids, chosen, onChange }) => {
  const count = ids.filter((id) => chosen.has(id)).length;
  return (
    <FormControlLabel
      label={label}
      slotProps={{ typography: { fontWeight: 700 } }}
      control={
        <Checkbox
          checked={count === ids.length}
          indeterminate={count > 0 && count < ids.length}
          onChange={(_, on) => onChange(toggleDecks(chosen, ids, on))}
        />
      }
    />
  );
};
