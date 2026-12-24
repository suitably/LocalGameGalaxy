import React from 'react';
import { Box, ButtonBase, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { onHover } from '../../../lib/hover';
import { pieceTint } from '../../../lib/pieceTint';
import { gridLine, scoreNumberSx } from './kniffelBoardStyles';

interface KniffelPlayerHeaderProps {
  name: string;
  total: number;
  /** Seat of the player, for the column colour. */
  slot: number;
  isActive: boolean;
  onSwitch: () => void;
  /** Without it the whole head switches to the player. */
  onRename?: () => void;
}

/** Head of a player's column: the name renames, the total gives this player the turn. */
export const KniffelPlayerHeader: React.FC<KniffelPlayerHeaderProps> = ({
  name,
  total,
  slot,
  isActive,
  onSwitch,
  onRename,
}) => {
  const { t } = useTranslation();
  const nameText = (
    <Typography variant="subtitle2" component="span" fontWeight="bold" noWrap maxWidth="100%">
      {name}
    </Typography>
  );
  const totalText = (
    <Typography variant="h6" component="span" sx={scoreNumberSx}>
      {total}
    </Typography>
  );
  const buttonSx = {
    // Over the padding of the head, which keeps the columns as wide as the cells below.
    display: 'flex',
    width: 'calc(100% + 16px)',
    mx: -1,
    minHeight: 44,
    px: 0.5,
    '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 },
    ...onHover({ bgcolor: (theme) => pieceTint(theme, slot, 0.28) }),
  } as const;

  return (
    <Box
      aria-current={isActive ? 'true' : undefined}
      sx={{
        flex: 1,
        minWidth: 50,
        px: 1,
        textAlign: 'center',
        borderLeft: gridLine,
        bgcolor: (theme) => pieceTint(theme, slot),
        borderBottom: 2,
        borderBottomColor: isActive ? 'primary.main' : 'transparent',
      }}
    >
      {onRename ? (
        <>
          <ButtonBase
            onClick={onRename}
            aria-label={t('lobby.renamePlayer', { name })}
            sx={buttonSx}
          >
            {nameText}
          </ButtonBase>
          <ButtonBase
            onClick={onSwitch}
            aria-label={`${total}, ${t('common.passAndPlay.switchTo', { name })}`}
            sx={buttonSx}
          >
            {totalText}
          </ButtonBase>
        </>
      ) : (
        <ButtonBase onClick={onSwitch} sx={{ ...buttonSx, flexDirection: 'column', py: 1 }}>
          {nameText}
          {totalText}
        </ButtonBase>
      )}
    </Box>
  );
};
