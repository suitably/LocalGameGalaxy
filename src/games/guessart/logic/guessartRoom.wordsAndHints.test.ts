import { describe, expect, it } from 'vitest';
import { guessArtRoomReducer, initialGuessArtRoom, type GuessArtRoomAction } from './guessartRoom';

const start: GuessArtRoomAction = {
  type: 'start',
  players: [
    { id: 'h', name: 'Hanna' },
    { id: 'a', name: 'Alex' },
  ],
  language: 'en',
  manual: true,
};

describe('guessart room audit 2', () => {
  it('LR-9: a blank word is not accepted as the round word (the guesser would face an empty puzzle)', () => {
    const s = guessArtRoomReducer(initialGuessArtRoom('h'), start);
    const next = guessArtRoomReducer(s, {
      type: 'selectWord',
      payload: { word: '   ' },
      language: 'en',
    });
    expect(next.game?.status).toBe('selecting');
  });

  it('LR-10: a hint request never throws inside the host reducer', () => {
    let s = guessArtRoomReducer(initialGuessArtRoom('h'), start);
    s = guessArtRoomReducer(s, { type: 'selectWord', payload: { word: '' }, language: 'en' });
    s = guessArtRoomReducer(s, { type: 'submitDrawing', canvasData: '{}' });
    if (s.game?.status === 'guessing')
      expect(() => guessArtRoomReducer(s, { type: 'hint', language: 'en' })).not.toThrow();
    else expect(s.game?.status).toBe('selecting');
  });
});
