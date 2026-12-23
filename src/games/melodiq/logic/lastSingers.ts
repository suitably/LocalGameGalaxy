/**
 * The last singers of this device [ID: LOGIC-MELODIQ-LAST-SINGERS]
 *
 * The host remembers the singer list of the playing song (stored under
 * `STORAGE_KEYS.ACTIVE_SESSION`, a list of `ActivePlayer`; older snapshots are valid). New queue
 * entries and songs started without a list begin with it, so the default singers are whoever
 * sang last. Without a remembered list (fresh install) the first profile is the singer.
 */
import { withoutDisconnectedRemotes } from './singerFilter';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { ActivePlayer, MelodiqParticipant, UserProfile } from '../types';
import { BOT_PROFILE_ID } from './botProfile';
import { STORED_SINGER_VOLUME } from './singerDefaults';
import { isProfileEntry, isSingerEntry, readList } from './persistedState';

/** The remembered list, or null when nothing was stored (or the stored value is no list). */
export function readLastSingers(): ActivePlayer[] | null {
  return readList(STORAGE_KEYS.ACTIVE_SESSION, isSingerEntry);
}

export function writeLastSingers(players: ActivePlayer[]): void {
  storage.setJson(STORAGE_KEYS.ACTIVE_SESSION, players);
}

/** The list to remember after the playing song's singers were set or changed. */
export function nextLastSingers(current: MelodiqParticipant[]): ActivePlayer[] {
  return current.map((p) => ({ ...p, profileId: p.profileId ?? p.deviceId }));
}

/** The remembered list without the deleted profile; undefined when there is nothing to change. */
export function withoutProfile(
  remembered: ActivePlayer[] | null,
  profileId: string,
): ActivePlayer[] | undefined {
  if (!remembered || !remembered.some((p) => p.profileId === profileId)) return undefined;
  return remembered.filter((p) => p.profileId !== profileId);
}

/**
 * Singers a new queue entry or a directly started song begins with. Local singers whose profile
 * is gone are dropped, and, when the connected phones are known (`connectedIds`), so are phones
 * that are no longer connected. If nothing is left, the first profile sings.
 */
export function startingSingers(
  remembered: ActivePlayer[] | null,
  profiles: Pick<UserProfile, 'id'>[],
  connectedIds: ReadonlySet<string> | null = null,
): ActivePlayer[] {
  const kept = withoutDisconnectedRemotes(remembered ?? [], connectedIds).filter(
    (p) =>
      p.isRemote ||
      p.profileId === BOT_PROFILE_ID ||
      profiles.some((prof) => prof.id === p.profileId),
  );
  if (kept.length > 0 || profiles.length === 0) return kept;
  return [
    {
      profileId: profiles[0].id,
      deviceId: '',
      volume: STORED_SINGER_VOLUME,
      muted: true,
      latency: 0,
    },
  ];
}

/** `startingSingers` from storage. */
export function loadStartingSingers(
  connectedIds: ReadonlySet<string> | null = null,
): ActivePlayer[] {
  const profiles = readList(STORAGE_KEYS.PROFILES, isProfileEntry);
  return startingSingers(readLastSingers(), profiles ?? [], connectedIds);
}

/**
 * `singers` with someone who sings into this device's first microphone: unchanged when a local
 * singer is listed, else with the first profile added. Local entries without a profile go, they
 * would take the first microphone and never sing.
 */
export function withLocalSinger(
  singers: MelodiqParticipant[],
  profiles: UserProfile[],
): MelodiqParticipant[] {
  const isLocal = (p: MelodiqParticipant) => !p.isRemote && p.profileId !== BOT_PROFILE_ID;
  const kept = singers.filter((p) => !isLocal(p) || profiles.some((x) => x.id === p.profileId));
  const [first] = profiles;
  if (!first || kept.some(isLocal)) return kept;
  return [
    ...kept,
    {
      profileId: first.id,
      name: first.name,
      hue: first.hue,
      deviceId: '',
      volume: STORED_SINGER_VOLUME,
      muted: false,
      latency: 0,
    },
  ];
}
