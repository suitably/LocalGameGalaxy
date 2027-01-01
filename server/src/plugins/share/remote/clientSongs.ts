import type { ClientSong, RemoteSongSource } from '../../../core/types';
import { queryMatcher } from '../../../utils/searchText';
import type { RemoteLibrary } from './library';
import type { VisibleSong } from './view';

/** A larger karaoke `.txt` is none. */
const MAX_TXT_BYTES = 2 * 1024 * 1024;

/**
 * A song of another device in the form of a library song, without its `.txt`. Its media URLs point
 * at this server, which passes them through; `origin` says where it is.
 */
function clientSong({ hostId, hostName, song }: VisibleSong, token: string): ClientSong {
  const { meta, id, title, artist } = song;
  const url = (name: string | undefined): string | null => {
    if (!name) return null;
    const query = new URLSearchParams({ remote: hostId, song: id, path: name, token });
    return `/media?${query}`;
  };
  const { media, txt, videoUrl, hasNotes, ...fields } = meta;
  // the file name is this server's business: the text itself comes as `txtContent`
  void txt;
  return {
    ...fields,
    id,
    title,
    artist,
    video: videoUrl ?? url(media.video),
    audio: url(media.audio),
    originalAudio: url(media.originalAudio),
    instrumentalAudio: url(media.instrumentalAudio),
    vocalsAudio: url(media.vocalsAudio),
    cover: url(media.cover),
    background: url(media.background),
    txtPath: '',
    txtContent: '',
    karaoke: true,
    hasNotes,
    scores: [],
    recordings: [],
    origin: { hostId, name: hostName },
  };
}

/** The songs of the other devices as the song routes answer them. */
export const remoteSongSource = (library: RemoteLibrary): RemoteSongSource => ({
  list(local, token, search) {
    void library.refresh();
    let found = library.songs(local);
    if (search) {
      const matches = queryMatcher(search);
      found = found.filter(({ song: { title, artist, meta } }) =>
        matches([title, artist, meta.genre ?? '', meta.language ?? ''].join(' ')),
      );
    }
    return found.map((song) => clientSong(song, token));
  },

  async get(songId, local, token) {
    await library.refreshWithin(3000);
    const found = library.find(songId, local);
    if (!found) return null;
    const { hostId, song } = found;
    const res = await library
      .openFile(hostId, songId, song.meta.txt, undefined, new AbortController().signal)
      .catch(() => null);
    if (!res?.ok || Number(res.headers.get('content-length')) > MAX_TXT_BYTES) {
      await res?.body?.cancel();
      return null;
    }
    const text = await res.text().catch(() => null);
    if (text === null) return null;
    return { ...clientSong(found, token), txtContent: text.replace(/^\uFEFF/, '') };
  },
});
