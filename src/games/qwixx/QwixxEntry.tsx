/**
 * Qwixx on one device, or in a party room when the URL names one (`?room=`) [ID: GAME-QWIXX-ENTRY]
 */
import React from 'react';
import { parseGameUrlParams } from '../../modules/sharing';
import { GameHelp } from '../../components/common/GameHelp';
import { QwixxGame } from './QwixxGame';
import { QwixxRoomGame } from './QwixxRoomGame';

export const QwixxEntry: React.FC = () => {
  const room = parseGameUrlParams().get('room');
  // On one device the game has its own header menu, with the rules in it.
  if (!room) return <QwixxGame />;
  return (
    <>
      <GameHelp i18nKey="games.qwixx.room.help" />
      <QwixxRoomGame roomId={room.toUpperCase()} />
    </>
  );
};
