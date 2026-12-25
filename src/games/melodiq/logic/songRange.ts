/**
 * The part of the audio a song plays [ID: LOGIC-MELODIQ-SONG-RANGE]
 *
 * UltraStar headers: `#START` in seconds, `#END` in milliseconds, both with dot or comma decimals.
 */
export type TxtHeaders = Record<string, string> | undefined;

/** An `#END` up to this is taken as seconds: no song ends within its first second. */
const END_SECONDS_LIMIT = 1000;

const positive = (raw: string | undefined): number | null => {
  const value = Number(raw?.trim().replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : null;
};

/** Where the song starts; 0 without a usable `#START`. */
export const songStartSec = (headers: TxtHeaders): number => positive(headers?.START) ?? 0;

/** Where the song is over; null without a usable `#END` (the audio's own end counts). */
export function songEndSec(headers: TxtHeaders): number | null {
  const raw = positive(headers?.END);
  if (raw === null) return null;
  const end = raw > END_SECONDS_LIMIT ? raw / 1000 : raw;
  return end > songStartSec(headers) ? end : null;
}
