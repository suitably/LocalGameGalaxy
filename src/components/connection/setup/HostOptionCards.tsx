import React, { useId } from 'react';
import { alpha, Box, Chip, Radio, RadioGroup, Typography } from '@mui/material';
import ComputerIcon from '@mui/icons-material/ComputerRounded';
import DnsIcon from '@mui/icons-material/DnsRounded';
import SmartphoneIcon from '@mui/icons-material/SmartphoneRounded';
import { useTranslation } from 'react-i18next';
import { HOST_OPTIONS, type HostOptionId } from './hostOptions';

const ICONS: Record<HostOptionId, typeof ComputerIcon> = {
  device: SmartphoneIcon,
  computer: ComputerIcon,
  always_on: DnsIcon,
};

interface HostOptionCardsProps {
  value: HostOptionId;
  recommended: HostOptionId;
  onChange: (option: HostOptionId) => void;
}

/** "Where should your games run?" as choice cards: native radio buttons, so arrow keys work. */
export const HostOptionCards: React.FC<HostOptionCardsProps> = ({
  value,
  recommended,
  onChange,
}) => {
  const { t } = useTranslation();
  const id = useId();
  return (
    <RadioGroup
      aria-label={t('server.setup.dialog_title')}
      value={value}
      onChange={(_, next) => onChange(next as HostOptionId)}
      sx={{
        display: 'grid',
        gap: { xs: 1, md: 1.5 },
        gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' },
      }}
    >
      {HOST_OPTIONS.map((option) => {
        const Icon = ICONS[option];
        const selected = option === value;
        const titleId = `${id}-${option}`;
        return (
          <Box
            key={option}
            component="label"
            sx={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 1.5,
              p: { xs: 1.5, md: 2 },
              cursor: 'pointer',
              borderRadius: 3,
              border: 2,
              borderColor: selected ? 'primary.main' : 'divider',
              bgcolor: (theme) =>
                selected ? alpha(theme.palette.primary.main, 0.12) : 'transparent',
              '&:hover': { borderColor: selected ? 'primary.main' : 'text.secondary' },
              '&:has(input:focus-visible)': {
                outline: '3px solid',
                outlineColor: 'secondary.main',
                outlineOffset: 2,
              },
            }}
          >
            <Icon />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography id={titleId} component="span" sx={{ display: 'block', fontWeight: 600 }}>
                {t(`server.setup.options.${option}.title`)}
              </Typography>
              <Typography
                id={`${titleId}-desc`}
                component="span"
                variant="body2"
                color="text.secondary"
                sx={{ display: 'block', mt: 0.5 }}
              >
                {t(`server.setup.options.${option}.desc`)}
              </Typography>
              {option === recommended && (
                <Chip
                  id={`${titleId}-badge`}
                  size="small"
                  color="primary"
                  label={t('server.setup.recommended')}
                  sx={{ mt: 1 }}
                />
              )}
            </Box>
            <Radio
              value={option}
              sx={{ p: 0 }}
              slotProps={{
                input: {
                  'aria-labelledby': titleId,
                  'aria-describedby':
                    option === recommended ? `${titleId}-badge ${titleId}-desc` : `${titleId}-desc`,
                },
              }}
            />
          </Box>
        );
      })}
    </RadioGroup>
  );
};
