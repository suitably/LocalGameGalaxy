import React, { useState } from 'react';
import { SettingSlider } from '../../../components/settings';
import type { SliderCommitMode } from './settingsSectionTypes';

type SliderProps = React.ComponentProps<typeof SettingSlider>;

interface CommitSliderProps extends Omit<
  SliderProps,
  'label' | 'value' | 'onChange' | 'onChangeCommitted'
> {
  label: (value: number) => string;
  value: number;
  commitMode?: SliderCommitMode;
  /** Called on every move, in 'live' mode only. */
  onValue?: (value: number) => void;
  /** Called when the slider is released. */
  onCommit?: (value: number) => void;
}

/** Setting slider that keeps the dragged value locally and says when to hand it on. */
export const CommitSlider: React.FC<CommitSliderProps> = ({
  label,
  value,
  commitMode = 'live',
  onValue,
  onCommit,
  ...slider
}) => {
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? value;
  return (
    <SettingSlider
      {...slider}
      label={label(shown)}
      value={shown}
      onChange={(_, v) => {
        const next = v as number;
        setDrag(next);
        if (commitMode === 'live') onValue?.(next);
      }}
      onChangeCommitted={(_, v) => {
        setDrag(null);
        onCommit?.(v as number);
      }}
    />
  );
};
