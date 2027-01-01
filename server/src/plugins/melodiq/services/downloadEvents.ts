/** Who wants to know about the song of a download; the download runner knows none of them. */
type Listener = (songId: string, wantsStems: boolean) => void;

const listeners = new Set<Listener>();

export function onSongDownloaded(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** `wantsStems` is false for a new song of a download that opted out of separation (#941). */
export function announceDownloadedSong(songId: string, wantsStems: boolean): void {
  for (const listener of listeners) listener(songId, wantsStems);
}
