import React, { useState } from 'react';
import { Box, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { VocalLaneMode } from '../stage/logic/vocalLane';
import { getVocalLaneMode, setVocalLaneMode } from '../stage/logic/vocalLaneMode';

const MODES: VocalLaneMode[] = ['off', 'lyrics', 'pitch'];

/** What the vocal lane under the band shows: nothing, lyrics, or lyrics with pitch bars. */
export const VocalLaneSetting: React.FC = () => {
  const { t } = useTranslation();
  const k = (key: string) => t(`games.melodiq_notes.vocal_lane.${key}`);
  const [mode, setMode] = useState(getVocalLaneMode);

  return (
    <Box>
      <Typography variant="subtitle1" fontWeight={700}>
        {k('title')}
      </Typography>
      <ToggleButtonGroup
        exclusive
        size="small"
        value={mode}
        aria-label={k('title')}
        onChange={(_, next: VocalLaneMode | null) => {
          if (!next) return;
          setVocalLaneMode(next);
          setMode(next);
        }}
        sx={{ my: 1 }}
      >
        {MODES.map((m) => (
          <ToggleButton key={m} value={m}>
            {k(m)}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <Typography variant="body2" color="text.secondary">
        {k('hint')}
      </Typography>
    </Box>
  );
};
