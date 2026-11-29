import { useState } from 'react';
import { IconButton, Slider, Stack, Typography } from '@mui/material';
import MinusIcon from '@mui/icons-material/RemoveRounded';
import PlusIcon from '@mui/icons-material/AddRounded';
import { useTranslation } from 'react-i18next';
import { TOUCH_TARGET } from '../../../../lib/touchTarget';
import type { Section } from '../logic/sections';
import { nudgeSpan, type BarSpan } from '../logic/sectionGroups';

interface LoopRangeSliderProps {
  sections: Section[];
  /** The loop (or the pick) shown on the slider; null shows the whole song. */
  span: BarSpan | null;
  onCommit: (span: BarSpan) => void;
}

const stepSx = { width: TOUCH_TARGET, height: TOUCH_TARGET };

/**
 * Any run of bars as a loop, across the strip's groups: drag the two handles, or move each edge
 * bar by bar with its steppers (precise on a phone, where one bar is a few pixels wide).
 */
export function LoopRangeSlider({ sections, span, onCommit }: LoopRangeSliderProps) {
  const { t } = useTranslation();
  const k = (key: string) => t(`games.melodiq_notes.stage.${key}`);
  const [drag, setDrag] = useState<number[] | null>(null);
  const count = sections.length;
  if (count < 2) return null;
  const shown = span ?? { first: 0, last: count - 1 };
  const value = drag ?? [shown.first, shown.last];
  const barOf = (v: number, edge: number) =>
    edge === 0 ? sections[v].firstBar : sections[v].lastBar;
  const nudge = (edge: 'first' | 'last', delta: number) =>
    onCommit(nudgeSpan(shown, edge, delta, count));

  const stepper = (edge: 'first' | 'last') => {
    const i = edge === 'first' ? 0 : 1;
    return (
      <Stack direction="row" alignItems="center">
        <IconButton
          aria-label={k(`loop_${edge}_earlier`)}
          sx={stepSx}
          onClick={() => nudge(edge, -1)}
        >
          <MinusIcon fontSize="small" />
        </IconButton>
        <Typography variant="body2" sx={{ minWidth: 28, textAlign: 'center' }}>
          {barOf(value[i], i)}
        </Typography>
        <IconButton aria-label={k(`loop_${edge}_later`)} sx={stepSx} onClick={() => nudge(edge, 1)}>
          <PlusIcon fontSize="small" />
        </IconButton>
      </Stack>
    );
  };

  return (
    <Stack
      direction="row"
      alignItems="center"
      justifyContent="space-between"
      columnGap={0.5}
      flexWrap="wrap"
      useFlexGap
    >
      {stepper('first')}
      <Slider
        size="small"
        min={0}
        max={count - 1}
        step={1}
        value={value}
        disableSwap
        valueLabelDisplay="auto"
        valueLabelFormat={barOf}
        getAriaLabel={(i) => k(i === 0 ? 'loop_first' : 'loop_last')}
        getAriaValueText={(v, i) => String(barOf(v, i))}
        // own row on phones, steppers below
        sx={{ flex: { xs: '1 1 100%', sm: '1 1 120px' }, mx: 1, order: { xs: -1, sm: 0 } }}
        onChange={(_, v) => setDrag(v as number[])}
        onChangeCommitted={(_, v) => {
          setDrag(null);
          const [first, last] = v as number[];
          onCommit({ first, last });
        }}
      />
      {stepper('last')}
    </Stack>
  );
}
