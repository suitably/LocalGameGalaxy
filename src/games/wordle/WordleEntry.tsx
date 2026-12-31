/**
 * Word Guess on one device, or in a party room when the URL names one (`?room=`)
 * [ID: GAME-WORDLE-ENTRY]
 */
import React from 'react';
import { parseGameUrlParams } from '../../modules/sharing';
import { GameHelp } from '../../components/common/GameHelp';
import { WordleGame } from './WordleGame';
import { WordleRoomGame } from './WordleRoomGame';

export const WordleEntry: React.FC = () => {
  const room = parseGameUrlParams().get('room');
  // On one device the game has its own header menu, with the rules in it.
  if (!room) return <WordleGame />;
  return (
    <>
      <GameHelp i18nKey="wordle.room.help" />
      <WordleRoomGame roomId={room.toUpperCase()} />
    </>
  );
};
