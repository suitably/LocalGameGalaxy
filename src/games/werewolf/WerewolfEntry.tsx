/**
 * Werewolf on one device, or in a party room when the URL names one (`?room=`)
 * [ID: GAME-WEREWOLF-ENTRY]
 */
import React from 'react';
import { parseGameUrlParams } from '../../modules/sharing';
import { GameHelp } from '../../components/common/GameHelp';
import { WerewolfGame } from './WerewolfGame';
import { WerewolfRoomGame } from './WerewolfRoomGame';

export const WerewolfEntry: React.FC = () => {
  const room = parseGameUrlParams().get('room');
  // On one device the game has its own header menu, with the rules in it.
  if (!room) return <WerewolfGame />;
  return (
    <>
      <GameHelp i18nKey="games.werewolf.room.help" />
      <WerewolfRoomGame roomId={room.toUpperCase()} />
    </>
  );
};
