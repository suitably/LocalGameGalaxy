/** Who wants to know about a new song of a download; the download runner knows none of them. */
type Listener = (songId: string) => void;

const listeners = new Set<Listener>();

export function onSongDownloaded(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function announceDownloadedSong(songId: string): void {
  for (const listener of listeners) listener(songId);
}
