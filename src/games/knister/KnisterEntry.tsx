/**
 * Knister on one device, or in a party room when the URL names one (`?room=`) [ID: GAME-KNISTER-ENTRY]
 */
import React from 'react';
import { parseGameUrlParams } from '../../modules/sharing';
import { GameHelp } from '../../components/common/GameHelp';
import { KnisterPoints } from './components/KnisterPoints';
import { KnisterGame } from './KnisterGame';
import { KnisterRoomGame } from './KnisterRoomGame';

export const KnisterEntry: React.FC = () => {
  const room = parseGameUrlParams().get('room');
  // On one device the game has its own header menu, with the rules in it.
  if (!room) return <KnisterGame />;
  return (
    <>
      <GameHelp i18nKey="games.knister.help">
        <KnisterPoints />
      </GameHelp>
      <KnisterRoomGame roomId={room.toUpperCase()} />
    </>
  );
};
