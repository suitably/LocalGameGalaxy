/**
 * What USDB's pages mean and what its forms want [ID: SERVER-MELODIQ-USDB-HTML]
 *
 * Pure and without server imports: the Android app asks USDB itself and uses this file too
 * (`src/lib/deviceSongs/usdbClient.ts`).
 */
import { htmlToText } from './htmlText';

interface UsdbSongResult {
  usdbId: string;
  artist: string;
  title: string;
  genre: string;
  year: string;
  edition: string;
  goldenNotes: string;
  language: string;
  creator: string;
  rating: string;
  views: string;
}

export interface UsdbSearchResult {
  songs: UsdbSongResult[];
  totalResults: number;
  totalPages: number;
}

export function parseUsdbSearch(html: string): UsdbSearchResult {
  const songs: UsdbSongResult[] = [];

  const clean = htmlToText;

  const starCount = (s: string): string => {
    const imgs = (s.match(/star(?:_on|_off)?\.(?:gif|png|jpg)/gi) || []).filter(
      (x) => x.includes('on') || !x.includes('off'),
    );
    if (imgs.length) return '★'.repeat(imgs.length);
    const stars = (s.match(/★/g) || []).length;
    return stars ? '★'.repeat(stars) : clean(s).substring(0, 5);
  };

  const getTds = (rowHtml: string): string[] => {
    const tds: string[] = [];
    const re = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    let m: RegExpExecArray | null = re.exec(rowHtml);
    while (m !== null) {
      tds.push(m[1]);
      m = re.exec(rowHtml);
    }
    return tds;
  };

  const buildSong = (usdbId: string, tds: string[]): UsdbSongResult | null => {
    let titleIdx = -1;
    for (let i = 0; i < tds.length; i++) {
      if (
        /[?&]id=\d+/i.test(tds[i]) ||
        /link=detail/i.test(tds[i]) ||
        /view=detail/i.test(tds[i])
      ) {
        titleIdx = i;
        break;
      }
    }
    if (titleIdx <= 0 || titleIdx >= tds.length) {
      return null;
    }

    const artistIdx = titleIdx - 1;
    const artist = clean(tds[artistIdx]);
    const title = clean(tds[titleIdx]);
    if (!artist || !title || artist === 'Artist' || artist === 'Interpret') {
      return null;
    }

    const o = titleIdx;
    return {
      usdbId,
      artist,
      title,
      genre: clean(tds[o + 1] || ''),
      year: clean(tds[o + 2] || ''),
      edition: clean(tds[o + 3] || ''),
      goldenNotes: /yes|ja|true|1/i.test(clean(tds[o + 4] || '')) ? '⭐' : '',
      language: clean(tds[o + 5] || ''),
      creator: clean(tds[o + 6] || ''),
      rating: starCount(tds[o + 7] || ''),
      views: clean(tds[o + 8] || ''),
    };
  };

  // Strategy 1: Find rows matching data-songid attributes
  const dataRe = /<tr[^>]+data-songid="(\d+)"[^>]*>([\s\S]*?)<\/tr>/gi;
  let m: RegExpExecArray | null = dataRe.exec(html);
  let usedStrategy1 = false;
  while (m !== null) {
    usedStrategy1 = true;
    const song = buildSong(m[1], getTds(m[2]));
    if (song) songs.push(song);
    m = dataRe.exec(html);
  }

  // Strategy 2: Fallback to rows matching id="entry_XXXX"
  if (!usedStrategy1) {
    const namedRe = /<tr[^>]+id="(?:entry_|row_|song_)(\d+)"[^>]*>([\s\S]*?)<\/tr>/gi;
    m = namedRe.exec(html);
    while (m !== null) {
      usedStrategy1 = true;
      const song = buildSong(m[1], getTds(m[2]));
      if (song) songs.push(song);
      m = namedRe.exec(html);
    }
  }

  // Strategy 3: General fallback checking any <tr> that contains a view=detail link
  if (!usedStrategy1) {
    const anyRowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    m = anyRowRe.exec(html);
    while (m !== null) {
      const rowHtml = m[1];
      const idMatch =
        rowHtml.match(/view=detail[^"']*[?&]id=(\d+)/i) || rowHtml.match(/[?&]id=(\d+)/);
      if (idMatch) {
        const song = buildSong(idMatch[1], getTds(rowHtml));
        if (song) songs.push(song);
      }
      m = anyRowRe.exec(html);
    }
  }

  const match = html.match(/There are\s+(\d+)\s+results on\s+(\d+)\s+page/i);
  let totalResults = songs.length;
  let totalPages = 1;
  if (match) {
    totalResults = parseInt(match[1], 10);
    totalPages = parseInt(match[2], 10);
  }
  return { songs, totalResults, totalPages };
}

export interface UsdbSearchFilters {
  title?: string;
  artist?: string;
  edition?: string;
  language?: string;
  genre?: string;
  year?: string;
  creator?: string;
  limit?: string;
  order?: string;
  direction?: string;
  golden?: string;
  sc?: string;
  offset?: string;
}

/** The filters a typed search stands for: "Artist - Title", else the text as artist and as title. */
export function songQueryFilters(query: string): UsdbSearchFilters[] {
  const text = query.trim();
  // a hyphen inside a name ("a-ha", "AC-DC") separates nothing
  const [, artist, title] = /^(.+?)\s+-\s+(.+)$/.exec(text) ?? [];
  return artist ? [{ artist, title }] : [{ artist: text }, { title: text }];
}

/** One list of the results of all filters of a typed search, each song once. */
export function mergeUsdbResults(results: UsdbSearchResult[]): UsdbSearchResult {
  if (results.length === 1) return results[0];
  const songs = Array.from(
    new Map(results.flatMap((r) => r.songs).map((s) => [s.usdbId, s])).values(),
  );
  return { songs, totalResults: songs.length, totalPages: 1 };
}

/** Form body of USDB's search page (`?link=list`). */
export function usdbSearchForm(filters: UsdbSearchFilters): string {
  const {
    title = '',
    artist = '',
    edition = '',
    language = '',
    genre = '',
    year = '',
    creator = '',
    limit = '30',
    order = 'id',
    direction = 'asc',
    golden = '0',
    sc = '0',
    offset = '0',
  } = filters;

  return new URLSearchParams({
    interpret: artist,
    title,
    edition,
    language,
    genre,
    year,
    creator,
    user: '',
    order,
    ud: direction,
    limit,
    details: '1',
    start: offset.toString(),
    newsearch: 'Start Search',
    ...(golden === '1' ? { golden: '1' } : {}),
    ...(sc === '1' ? { songcheck: '1' } : {}),
  }).toString();
}

/** Form body of USDB's lyrics page (`?link=gettxt&id=`). */
export const USDB_LYRICS_FORM = 'wd=1';

/** The `.txt` on USDB's lyrics page; throws without one, e.g. when the login has expired. */
export function parseUsdbLyrics(html: string): string {
  const match = html.match(/<textarea[^>]*>([\s\S]*?)<\/textarea>/i);
  if (!match) {
    throw new Error(
      'Could not find lyrics textarea in USDB response. Make sure you are logged in.',
    );
  }
  return htmlToText(match[1]).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}
