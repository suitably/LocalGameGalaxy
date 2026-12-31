/**
 * Kniffel on one device, or in a party room when the URL names one (`?room=`) [ID: GAME-KNIFFEL-ENTRY]
 */
import React from 'react';
import { parseGameUrlParams } from '../../modules/sharing';
import { GameHelp } from '../../components/common/GameHelp';
import { KniffelGame } from './KniffelGame';
import { KniffelRoomGame } from './KniffelRoomGame';

export const KniffelEntry: React.FC = () => {
  const room = parseGameUrlParams().get('room');
  // On one device the game has its own header menu, with the rules in it.
  if (!room) return <KniffelGame />;
  return (
    <>
      <GameHelp i18nKey="games.kniffel.help" />
      <KniffelRoomGame roomId={room.toUpperCase()} />
    </>
  );
};
