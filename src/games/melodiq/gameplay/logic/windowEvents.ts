import type { PitchResult } from '../../audio/MicrophoneManager';
import type { PassiveGameState } from '../../types';

/** Window event carrying the host's full game state (`PassiveGameState`) to the passive screen's session. */
export const TV_GAME_STATE_EVENT = 'melodiq_tv_game_state';

/** Window event with the phone's own pitch, fired before the network round trip. */
export const LOCAL_PITCH_EVENT = 'melodiq_local_pitch';

export type TvGameStateEvent = CustomEvent<PassiveGameState>;

export interface LocalPitchDetail {
  pitch: PitchResult | null;
}
export type LocalPitchEvent = CustomEvent<LocalPitchDetail>;

/** Window event from the TV receiver: pause or resume the passive TV session like a local toggle. */
export const TV_PLAYBACK_COMMAND_EVENT = 'melodiq_tv_playback_command';

export type TvPlaybackCommandEvent = CustomEvent<'PAUSE' | 'RESUME'>;
