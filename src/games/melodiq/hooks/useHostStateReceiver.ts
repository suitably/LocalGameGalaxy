import { useState } from 'react';
import { TV_GAME_STATE_EVENT } from '../gameplay/logic/windowEvents';
import { createHostStateReceiver } from '../logic/hostStateStream';
import type { PassiveGameState } from '../types';

/**
 * The one entry for host game states on a phone or TV. `receive` hands every state to
 * `usePassiveSync` through the window event (clock, pitch, scores) and returns what changed, so
 * the caller sets React state only then. The returned object is stable.
 */
export function useHostStateReceiver() {
  const [api] = useState(() => {
    const receiver = createHostStateReceiver();
    return {
      receive(state: PassiveGameState) {
        window.dispatchEvent(new CustomEvent(TV_GAME_STATE_EVENT, { detail: state }));
        return receiver.receive(state, performance.now());
      },
      reset: receiver.reset,
    };
  });
  return api;
}
