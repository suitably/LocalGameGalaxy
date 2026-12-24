import type { Song } from '../../db';
import type { MelodiqParticipant } from '../../types';

export const song = {
  id: 's1',
  title: 'Song',
  artist: 'Artist',
  txtContent: '#TITLE:Song\n#ARTIST:Artist\n#BPM:120\n#GAP:0\n: 0 4 0 La\nE\n',
} as Song;
export const PROFILE = { id: 'p1', name: 'Player 1', hue: 190 };
/** What a new device starts with: the default profile, no microphone. */
export const NEW_SINGER: MelodiqParticipant[] = [{ profileId: 'p1', deviceId: '', muted: true }];

export const PHONE: MelodiqParticipant = {
  profileId: 'phone',
  deviceId: 'phone',
  name: 'Phone',
  isRemote: true,
};
/** What the host shows, and what the tests do to it. */
export const seen = {} as {
  view: string;
  singers: MelodiqParticipant[];
  phoneSings: () => void;
  leaveInvite: () => void;
  endSong: () => void;
};
