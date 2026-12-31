/**
 * Puts a running GuessArt game into the global header [ID: HOOK-GUESSART-HEADER]
 *
 * Back arrow = leave the game (homeAction), title = players/round or the secret word,
 * game actions = header menu items (phones: toggle stays visible, the rest in the burger menu).
 */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import TransferWithinAStationRoundedIcon from '@mui/icons-material/TransferWithinAStationRounded';
import PhonelinkRingRoundedIcon from '@mui/icons-material/PhonelinkRingRounded';
import { useHeaderLayout, type MenuItem } from '../../../context/headerLayoutContextCore';
import { howToPlayItem } from '../../../components/common/howToPlayItem';
import { TemporaryTurnChip } from '../components/TemporaryTurnChip';
import { gameNameOverride } from '../logic/gameNameOverride';
import type { GuessArtGameRecord, GuessArtRound } from '../logic/types';
import { useGuessArtHeaderTitle } from './useGuessArtHeaderTitle';

export interface GuessArtHeaderOptions {
  game: GuessArtGameRecord;
  round: GuessArtRound | null;
  isHost: boolean;
  /** The current turn can be moved to or from this device (`useGuessArtTurnSeat`). */
  canToggleTurn: boolean;
  isCurrentTurnLocal: boolean;
  isTemporaryTurn: boolean;
  onToggleLocalRemote: () => void;
  onExit: () => void;
  onOpenHistory: () => void;
  onEditGame: () => void;
  onOpenRules: () => void;
  onOpenShareLinks: () => void;
}

export function useGuessArtHeader(options: GuessArtHeaderOptions): void {
  const { game, round, isHost, canToggleTurn, isCurrentTurnLocal, isTemporaryTurn } = options;
  const { t } = useTranslation();
  const { setHomeAction, setCustomHeaderActions, setMenuItems } = useHeaderLayout();

  // Menu items are compared by label only, so their actions read the latest callbacks.
  const callbacks = useRef(options);
  useEffect(() => {
    callbacks.current = options;
  });

  useEffect(() => {
    setHomeAction(() => callbacks.current.onExit());
    return () => {
      setHomeAction(null);
      setCustomHeaderActions(null);
      setMenuItems([]);
    };
  }, [setHomeAction, setCustomHeaderActions, setMenuItems]);

  const { currentTurnName: switchName } = useGuessArtHeaderTitle(
    game,
    round,
    isCurrentTurnLocal,
    gameNameOverride.getEffectiveGameName(game.id, game.name),
  );

  useEffect(() => {
    setCustomHeaderActions(isTemporaryTurn ? <TemporaryTurnChip name={switchName} /> : null);
  }, [isTemporaryTurn, switchName, setCustomHeaderActions]);

  const hasRound = Boolean(round);
  useEffect(() => {
    const items: MenuItem[] = [];
    if (canToggleTurn && hasRound) {
      items.push({
        label: t(isCurrentTurnLocal ? 'common.playsOnOwnPhone' : 'common.playHereAs', {
          name: switchName,
        }),
        icon: isCurrentTurnLocal ? (
          <PhonelinkRingRoundedIcon />
        ) : (
          <TransferWithinAStationRoundedIcon />
        ),
        action: () => callbacks.current.onToggleLocalRemote(),
        showAlways: true,
      });
    }
    if (isHost && hasRound) {
      items.push({
        label: t('guessart.shareGameLink'),
        icon: <ShareRoundedIcon />,
        action: () => callbacks.current.onOpenShareLinks(),
        place: 'players',
      });
    }
    items.push(
      {
        label: t('guessart.editGame'),
        icon: <EditRoundedIcon />,
        action: () => callbacks.current.onEditGame(),
      },
      {
        label: t('guessart.viewHistory'),
        icon: <HistoryRoundedIcon />,
        action: () => callbacks.current.onOpenHistory(),
      },
      howToPlayItem(t, () => callbacks.current.onOpenRules()),
    );
    setMenuItems(items);
  }, [t, isHost, canToggleTurn, hasRound, isCurrentTurnLocal, switchName, setMenuItems]);
}
