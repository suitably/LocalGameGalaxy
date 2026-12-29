import { Box, Button, ToggleButton, ToggleButtonGroup, Tooltip } from '@mui/material';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDartsGame, type ThrowMultiplier, type ThrowValue } from '../useDartsGame';
import BackspaceIcon from '@mui/icons-material/BackspaceRounded';
import { onHover } from '../../../lib/hover';
import { makeThrow } from '../logic/dartThrow';

const NUMBERS: ThrowValue[] = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
];

type DartsGameState = ReturnType<typeof useDartsGame>;

interface Props {
  state: DartsGameState;
  /** Short landscape: 40px keys so the pad fits the 390px height beside the scoreboard. */
  compact?: boolean;
}

export function DartsInput({ state, compact = false }: Props) {
  const keyHeight = compact ? 40 : 48;
  const { t } = useTranslation();
  const { addThrow, undoThrow } = state;
  const isOver = state.result.status !== 'running';
  const [multiplier, setMultiplier] = useState<ThrowMultiplier>(1);

  const handleNumberClick = (value: ThrowValue) => {
    if (isOver) return;

    addThrow(makeThrow(value, multiplier));

    // Reset multiplier after throw
    setMultiplier(1);
  };

  const handleMultiplierChange = (
    _event: React.MouseEvent<HTMLElement>,
    newMultiplier: ThrowMultiplier | null,
  ) => {
    if (newMultiplier !== null) {
      setMultiplier(newMultiplier);
    }
  };

  const toggleY = compact ? 0.75 : 1.5;

  return (
    <Box sx={{ p: 1 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1, gap: 1 }}>
        <ToggleButtonGroup
          value={multiplier}
          exclusive
          onChange={handleMultiplierChange}
          aria-label={t('games.darts.multiplier')}
          sx={{ flexGrow: 1 }}
          color="primary"
          disabled={isOver}
        >
          <ToggleButton
            value={1}
            aria-label={t('games.darts.single')}
            sx={{ flex: 1, minWidth: 0, px: compact ? 0.5 : 1.5, py: toggleY, fontWeight: 'bold' }}
          >
            {t('games.darts.single')}
          </ToggleButton>
          <ToggleButton
            value={2}
            aria-label={t('games.darts.double')}
            sx={{ flex: 1, minWidth: 0, px: compact ? 0.5 : 1.5, py: toggleY, fontWeight: 'bold' }}
          >
            {t('games.darts.double')}
          </ToggleButton>
          <ToggleButton
            value={3}
            aria-label={t('games.darts.triple')}
            sx={{ flex: 1, minWidth: 0, px: compact ? 0.5 : 1.5, py: toggleY, fontWeight: 'bold' }}
          >
            {t('games.darts.triple')}
          </ToggleButton>
        </ToggleButtonGroup>

        <Tooltip title={t('common.a11y.undo_throw')}>
          <span>
            <Button
              variant="outlined"
              color="error"
              onClick={undoThrow}
              aria-label={t('common.a11y.undo_throw')}
              disabled={state.turns.length === 0 && state.currentTurnThrows.length === 0}
              sx={{
                px: compact ? 1 : { xs: 1.5, sm: 3 },
                minWidth: compact ? 0 : 48,
                height: '100%',
              }}
            >
              <BackspaceIcon />
            </Button>
          </span>
        </Tooltip>
      </Box>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', margin: -0.5 }}>
        {/* 1 to 20 */}
        {NUMBERS.map((num) => (
          <Box sx={{ width: { xs: '25%', sm: '16.66%' }, p: 0.5 }} key={num}>
            <Button
              fullWidth
              variant="contained"
              color="inherit"
              onClick={() => handleNumberClick(num)}
              sx={{
                height: keyHeight,
                minWidth: 0,
                fontSize: '1.25rem',
                fontWeight: 'bold',
                bgcolor: 'background.paper',
                color: 'text.primary',
                border: 1,
                borderColor: 'divider',
                ...onHover({ bgcolor: 'action.hover' }),
              }}
              disabled={isOver}
            >
              {num}
            </Button>
          </Box>
        ))}

        {/* Special Buttons */}
        <Box sx={{ width: { xs: '50%', sm: '33.33%' }, p: 0.5 }}>
          <Button
            fullWidth
            variant="contained"
            color="success"
            onClick={() => handleNumberClick(25)}
            sx={{ height: keyHeight, fontWeight: 'bold' }}
            disabled={isOver || multiplier === 3} // No triple bull
          >
            {multiplier === 2 ? t('games.darts.bullseye') : t('games.darts.bull')}
          </Button>
        </Box>
        <Box sx={{ width: { xs: '50%', sm: '33.33%' }, p: 0.5 }}>
          <Button
            fullWidth
            variant="contained"
            color="error"
            onClick={() => handleNumberClick(0)}
            sx={{ height: keyHeight, fontWeight: 'bold' }}
            disabled={isOver}
          >
            {t('games.darts.miss')}
          </Button>
        </Box>
      </Box>
    </Box>
  );
}
