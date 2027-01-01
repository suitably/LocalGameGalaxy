import React from 'react';
import { Box, Paper, Typography, ButtonBase, Tooltip, IconButton, alpha } from '@mui/material';
import CloseIcon from '@mui/icons-material/CloseRounded';
import TouchAppIcon from '@mui/icons-material/TouchAppRounded';
import { useTranslation } from 'react-i18next';
import { transitionOf } from '../../../lib/motion';
import { useIsPhone } from '../../../hooks/useBreakpoint';
import { onHover } from '../../../lib/hover';

const KNISTER_NUMBERS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

interface KnisterNumberBarProps {
  selectedNumber: number | null;
  onSelectNumber: (num: number | null) => void;
  disabled?: boolean;
  /** Line above the numbers instead of the one for the local game. */
  title?: string;
}

export const KnisterNumberBar: React.FC<KnisterNumberBarProps> = ({
  selectedNumber,
  onSelectNumber,
  disabled = false,
  title,
}) => {
  const { t } = useTranslation();
  const isPhone = useIsPhone();

  return (
    <Paper
      elevation={0}
      sx={{
        p: { xs: 1, sm: 1.5 },
        borderRadius: 3,
        bgcolor: (theme) => alpha(theme.palette.text.primary, 0.04),
        border: (theme) => `1px solid ${alpha(theme.palette.text.primary, 0.1)}`,
        width: '100%',
        maxWidth: 520,
        mx: 'auto',
        userSelect: 'none',
        WebkitTouchCallout: 'none',
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          mb: { xs: 0.5, sm: 1 },
          px: 0.5,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
          <TouchAppIcon
            sx={{
              fontSize: '1.1rem',
              color: selectedNumber !== null ? 'warning.main' : 'text.secondary',
            }}
          />
          <Typography
            variant="caption"
            sx={{
              fontWeight: 800,
              color: selectedNumber !== null ? 'warning.main' : 'text.secondary',
              fontSize: { xs: '0.75rem', sm: '0.75rem' },
            }}
          >
            {title !== undefined
              ? title
              : selectedNumber !== null
                ? t('games.knister.selected_number_prompt', { num: selectedNumber })
                : t('games.knister.select_number_bar_title')}
          </Typography>
        </Box>

        {title === undefined && selectedNumber !== null && (
          <Tooltip title={t('games.knister.clear_selection')}>
            <IconButton
              size="small"
              onClick={() => onSelectNumber(null)}
              sx={{ color: 'text.secondary', ...onHover({ color: 'error.main' }) }}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {/* Number Buttons Row */}
      <Box
        sx={{
          display: 'grid',
          // Phones: two rows of 6 so each button is wider than 44px; otherwise one row of 11.
          gridTemplateColumns: isPhone ? 'repeat(6, 1fr)' : 'repeat(11, 1fr)',
          gap: { xs: '2px', sm: 0.8 },
        }}
      >
        {KNISTER_NUMBERS.map((num) => {
          const isSelected = selectedNumber === num;
          const isSeven = num === 7;

          return (
            <ButtonBase
              key={`bar-num-${num}`}
              disabled={disabled}
              onClick={() => {
                if (disabled) return;
                onSelectNumber(isSelected ? null : num);
              }}
              sx={{
                aspectRatio: isPhone ? 'auto' : '1',
                height: isPhone ? 48 : 'auto',
                minWidth: 0,
                borderRadius: 2,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: { xs: '0.9rem', sm: '1.15rem' },
                bgcolor: (theme) =>
                  isSelected
                    ? theme.palette.warning.main
                    : isSeven
                      ? alpha(theme.palette.warning.main, 0.15)
                      : theme.palette.background.paper,
                color: isSelected
                  ? 'warning.contrastText'
                  : isSeven
                    ? (theme) => (theme.palette.mode === 'dark' ? 'warning.main' : 'warning.dark')
                    : 'text.primary',
                border: '1.5px solid',
                borderColor: (theme) =>
                  isSelected || isSeven ? theme.palette.warning.main : theme.palette.divider,
                boxShadow: 'none',
                transform: isSelected ? 'scale(1.08)' : 'none',
                transition: transitionOf([
                  'background-color',
                  'color',
                  'border-color',
                  'transform',
                  'box-shadow',
                ]),
                cursor: disabled ? 'default' : 'pointer',
                ...onHover(
                  !disabled
                    ? {
                        bgcolor: (theme) =>
                          isSelected
                            ? theme.palette.warning.main
                            : alpha(theme.palette.warning.main, 0.25),
                        borderColor: 'warning.main',
                        transform: 'scale(1.05)',
                      }
                    : {},
                ),
                '&:active': !disabled ? { transform: 'scale(0.95)' } : {},
              }}
            >
              {num}
            </ButtonBase>
          );
        })}
      </Box>
    </Paper>
  );
};
