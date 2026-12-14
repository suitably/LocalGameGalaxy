/** Trimmed playlist name, or null when it is empty (nothing to create or rename). */
export function normalizePlaylistName(raw: string): string | null {
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}
