import React, { useId } from 'react';
import {
  Box,
  Checkbox,
  Typography,
  Switch,
  FormControlLabel,
  ToggleButton,
  ToggleButtonGroup,
} from '@mui/material';
import { ScrollSafeSlider } from '../common/ScrollSafeSlider';

interface SettingToggleGroupProps<T extends string | number> {
  title?: string;
  ariaLabel?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  description?: string;
  /** Round pill buttons instead of the default rectangular ones. */
  pill?: boolean;
}

/** Exclusive toggle button group with optional heading and description. */
export function SettingToggleGroup<T extends string | number>({
  title,
  ariaLabel,
  value,
  options,
  onChange,
  description,
  pill,
}: SettingToggleGroupProps<T>) {
  return (
    <Box sx={{ mt: 2 }}>
      {title && (
        <Typography variant="subtitle2" gutterBottom>
          {title}
        </Typography>
      )}
      <ToggleButtonGroup
        value={value}
        exclusive
        onChange={(_, next: T | null) => {
          if (next !== null) onChange(next);
        }}
        aria-label={ariaLabel ?? title}
        size="small"
        fullWidth
        sx={pill ? { borderRadius: 999 } : undefined}
      >
        {options.map((option) => (
          <ToggleButton
            key={option.value}
            value={option.value}
            sx={pill ? { borderRadius: 999 } : undefined}
          >
            {option.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {description && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {description}
        </Typography>
      )}
    </Box>
  );
}

interface SettingSliderProps extends Omit<React.ComponentProps<typeof ScrollSafeSlider>, 'sx'> {
  label: string;
  description?: string;
}

/** Slider with a label line above and an optional description below. */
export const SettingSlider: React.FC<SettingSliderProps> = ({ label, description, ...slider }) => (
  <Box sx={{ mt: 2 }}>
    <Typography gutterBottom sx={{ fontVariantNumeric: 'tabular-nums' }}>
      {label}
    </Typography>
    <ScrollSafeSlider {...slider} sx={{ width: '100%' }} />
    {description && (
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        {description}
      </Typography>
    )}
  </Box>
);

interface SettingSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  /** Heavier label, for an option that stands alone in a card. */
  strong?: boolean;
  /** Checkbox instead of a switch. */
  checkbox?: boolean;
}

/**
 * Labelled switch with an optional explanation below the label (DESIGN.md §6). Both are the label
 * of the control, so they share one left edge and a tap on either switches; screen readers get the
 * label as the name and the explanation as the description.
 */
export const SettingSwitch: React.FC<SettingSwitchProps> = ({
  checked,
  onChange,
  label,
  description,
  disabled,
  strong,
  checkbox,
}) => {
  const id = useId();
  const Control = checkbox ? Checkbox : Switch;
  return (
    <FormControlLabel
      sx={{ display: 'flex', alignItems: 'flex-start' }}
      disabled={disabled}
      control={
        <Control
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          slotProps={{
            input: {
              'aria-labelledby': `${id}-label`,
              'aria-describedby': description ? `${id}-description` : undefined,
            },
          }}
        />
      }
      // The padding puts the first line level with the control (checkbox 48px, switch 38px high).
      label={
        <Box component="span" sx={{ display: 'block', py: checkbox ? 1.5 : 0.875 }}>
          <Typography
            id={`${id}-label`}
            component="span"
            sx={{ display: 'block', fontWeight: strong ? 600 : undefined }}
          >
            {label}
          </Typography>
          {description && (
            <Typography
              id={`${id}-description`}
              variant="body2"
              component="span"
              color="text.secondary"
              sx={{ display: 'block' }}
            >
              {description}
            </Typography>
          )}
        </Box>
      }
    />
  );
};
