/**
 * Imposter on one device, or in a party room when the URL names one (`?room=`) [ID: GAME-IMPOSTER-ENTRY]
 */
import React from 'react';
import { parseGameUrlParams } from '../../modules/sharing';
import { GameHelp } from '../../components/common/GameHelp';
import { ImposterGame } from './ImposterGame';
import { ImposterRoomGame } from './ImposterRoomGame';

export const ImposterEntry: React.FC = () => {
  const room = parseGameUrlParams().get('room');
  // On one device the game has its own header menu, with the rules in it.
  if (!room) return <ImposterGame />;
  return (
    <>
      <GameHelp i18nKey="games.imposter.room.help" />
      <ImposterRoomGame roomId={room.toUpperCase()} />
    </>
  );
};
