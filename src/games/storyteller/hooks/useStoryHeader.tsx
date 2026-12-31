/**
 * Puts a running story into the global header [ID: HOOK-STORY-HEADER]
 *
 * Back arrow = leave the story (homeAction), title = name/turn/writer, actions = menu items
 * (phones: "read" and a pending "write here" stay visible, the rest in the burger menu).
 */
import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import PhonelinkRingRoundedIcon from '@mui/icons-material/PhonelinkRingRounded';
import TransferWithinAStationRoundedIcon from '@mui/icons-material/TransferWithinAStationRounded';
import { useHeaderLayout } from '../../../context/headerLayoutContextCore';
import { howToPlayItem } from '../../../components/common/howToPlayItem';
import { StoryHeaderTitle } from '../components/StoryHeaderTitle';
import { isStorySoFarHidden } from '../logic/modifiers';
import type { StoryGameRecord } from '../types';

export interface StoryHeaderOptions {
  game: StoryGameRecord;
  isCurrentTurnLocal: boolean;
  onExit: () => void;
  onOpenReader: () => void;
  onOpenEdit: () => void;
  onOpenHelp: () => void;
  onOpenShare: () => void;
  onToggleLocalRemote: () => void;
}

export function useStoryHeader(options: StoryHeaderOptions): void {
  const { game, isCurrentTurnLocal } = options;
  const { t } = useTranslation();
  const { setHomeAction, setCustomHeaderTitle, setMenuItems } = useHeaderLayout();

  // Menu items are compared by label only, so their actions read the latest callbacks.
  const callbacks = useRef(options);
  useEffect(() => {
    callbacks.current = options;
  });

  useEffect(() => {
    setHomeAction(() => callbacks.current.onExit());
    return () => {
      setHomeAction(null);
      setCustomHeaderTitle(null);
      setMenuItems([]);
    };
  }, [setHomeAction, setCustomHeaderTitle, setMenuItems]);

  const title = useMemo(
    () => <StoryHeaderTitle game={game} isCurrentTurnLocal={isCurrentTurnLocal} />,
    [game, isCurrentTurnLocal],
  );
  useEffect(() => {
    setCustomHeaderTitle(title);
  }, [title, setCustomHeaderTitle]);

  const readable = !isStorySoFarHidden(game);
  const activePlayer = game.players[game.currentPlayerIndex];
  const writer = activePlayer?.name || t('storyteller.defaultPlayer');
  // Joined through their link: this is their own phone, there is nothing to hand over.
  const onOwnPhone = isCurrentTurnLocal && Boolean(activePlayer?.seat?.joinedAt);
  useEffect(() => {
    const reader = {
      label: t('storyteller.readStory'),
      icon: <MenuBookRoundedIcon />,
      action: () => callbacks.current.onOpenReader(),
      showAlways: true,
    };
    const moveTurn = {
      label: t(isCurrentTurnLocal ? 'common.playsOnOwnPhone' : 'common.playHereAs', {
        name: writer,
      }),
      icon: isCurrentTurnLocal ? (
        <PhonelinkRingRoundedIcon />
      ) : (
        <TransferWithinAStationRoundedIcon color="warning" />
      ),
      action: () => callbacks.current.onToggleLocalRemote(),
      showAlways: !isCurrentTurnLocal,
    };
    setMenuItems([
      ...(readable ? [reader] : []),
      ...(onOwnPhone ? [] : [moveTurn]),
      {
        label: t('storyteller.shareLinksTitle'),
        icon: <ShareRoundedIcon />,
        action: () => callbacks.current.onOpenShare(),
        place: 'players',
      },
      {
        label: t('storyteller.editStory'),
        icon: <EditRoundedIcon />,
        action: () => callbacks.current.onOpenEdit(),
      },
      howToPlayItem(t, () => callbacks.current.onOpenHelp()),
    ]);
  }, [t, readable, writer, isCurrentTurnLocal, onOwnPhone, setMenuItems]);
}
