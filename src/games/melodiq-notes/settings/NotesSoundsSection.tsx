import React, { useState } from 'react';
import { Stack } from '@mui/material';
import { SoundSettingsSection } from '../components/SoundSettingsSection';
import { InstrumentSettings } from './InstrumentSettings';
import { JudgementPaletteSetting } from './JudgementPaletteSetting';
import { VocalLaneSetting } from './VocalLaneSetting';

/** Melodiq Notes "Sounds" settings: soundfont provider, per-instrument mapping, judgement palette, vocal lane. */
export const NotesSoundsSection: React.FC = () => {
  const [version, setVersion] = useState(0);
  return (
    <Stack spacing={3}>
      <SoundSettingsSection key={version} />
      <InstrumentSettings onReset={() => setVersion((v) => v + 1)} />
      <JudgementPaletteSetting />
      <VocalLaneSetting />
    </Stack>
  );
};
