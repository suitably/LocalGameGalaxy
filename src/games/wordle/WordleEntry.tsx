/**
 * Word Guess on one device, or in a party room when the URL names one (`?room=`)
 * [ID: GAME-WORDLE-ENTRY]
 */
import React from 'react';
import { parseGameUrlParams } from '../../modules/sharing';
import { WordleGame } from './WordleGame';
import { WordleRoomGame } from './WordleRoomGame';

export const WordleEntry: React.FC = () => {
  const room = parseGameUrlParams().get('room');
  return room ? <WordleRoomGame roomId={room.toUpperCase()} /> : <WordleGame />;
};
