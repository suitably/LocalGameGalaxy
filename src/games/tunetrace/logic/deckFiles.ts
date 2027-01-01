/**
 * Reads decks from the CSV files of the online collection and from TuneTrace's JSON files
 * [ID: GAME-TUNETRACE-DECK-FILES]
 */
import { getYouTubeVideoId } from '../../../modules/youtube';
import { cardNumber, deckId } from './cards';
import { csvRecords } from './csv';
import type { Deck, DeckOffer, LoadedDeck, Song, TextFile } from './types';

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';

/** The lists write an unknown year as "0" or leave it empty. */
const YEAR = /^[12]\d{3}$/;
const NUMBER = /^\d{1,5}$/;

function toSong(fields: Record<'title' | 'artist' | 'year' | 'type' | 'video', unknown>) {
  const title = text(fields.title);
  if (!title) return null;
  const youtubeId = getYouTubeVideoId(text(fields.video)) ?? '';
  const year = text(fields.year);
  const artistType = text(fields.type);
  const song: Song = {
    title,
    artist: text(fields.artist),
    youtubeId,
    ...(YEAR.test(year) && { year }),
    ...(artistType && { artistType }),
  };
  return song;
}

/**
 * `hitster-<region>.csv` or `hitster-<region>-<deck>.csv`; null for any other file. A browser
 * writes " (1)" behind the name of a file that is there already; `file` is without it.
 */
function parseDeckFileName(name: string): Pick<DeckOffer, 'id' | 'region' | 'file'> | null {
  const match = /^(hitster-([a-z]+)(?:-([a-z0-9]+))?)(?: ?\(\d+\))?\.csv$/.exec(name);
  return match && { id: deckId(match[3] ?? match[2]), region: match[2], file: `${match[1]}.csv` };
}

/** The region in the name of a deck file; undefined for any other file. */
export const regionOfFile = (name: string): string | undefined => parseDeckFileName(name)?.region;

type DeckCards = Pick<Deck, 'cards' | 'incomplete'>;

/** Keeps the cards without a usable video apart, so that nothing tries to play them. */
function sortCards(all: ReadonlyArray<readonly [string, Song]>): DeckCards {
  const incomplete = all.filter(([, song]) => !song.youtubeId);
  return {
    cards: Object.fromEntries(all.filter(([, song]) => song.youtubeId)),
    ...(incomplete.length > 0 && { incomplete: Object.fromEntries(incomplete) }),
  };
}

/** The collection's `playlists.csv`: which decks there are. */
export function parseCatalogue(csv: string): DeckOffer[] {
  return csvRecords(csv).flatMap(({ File: file = '', Game: name = '' }) => {
    const deck = parseDeckFileName(file);
    return deck ? [{ ...deck, name: name || deck.id }] : [];
  });
}

export function parseDeckCards(csv: string): DeckCards {
  return sortCards(
    csvRecords(csv).flatMap((row) => {
      const number = row['Card#'] ?? '';
      const song = toSong({
        title: row.Title,
        artist: row.Artist,
        year: row.Year,
        type: '',
        video: row.URL,
      });
      return song && NUMBER.test(number) ? [[cardNumber(number), song] as const] : [];
    }),
  );
}

/** The cards of a deck file; those without a usable video are left out. */
export const parseDeckCsv = (csv: string): Deck['cards'] => parseDeckCards(csv).cards;

/** TuneTrace's `songs.json` and `playlists.json`, which only make decks together. */
function parseJson(texts: readonly string[]): Deck[] {
  const rows = texts.flatMap((file) => {
    const data: unknown = JSON.parse(file.replace(/^\uFEFF/, ''));
    return Array.isArray(data) ? data.filter(isRow) : [];
  });
  const songs = new Map(
    rows.map((row) => [
      row.id,
      toSong({
        title: row.titel,
        artist: row.interpret,
        year: row.jahr,
        type: row.typ,
        video: row.youtube_id,
      }),
    ]),
  );
  return rows.flatMap(({ sku, playlistName, songs: numbers }) => {
    const code = text(sku);
    if (!/^[a-z0-9]+$/i.test(code) || !isRow(numbers)) return [];
    const cards = Object.entries(numbers).flatMap(([number, id]) => {
      const song = songs.get(id);
      return song && NUMBER.test(number) ? [[cardNumber(number), song] as const] : [];
    });
    const name = text(playlistName);
    return [{ id: deckId(code), ...(name && { name }), ...sortCards(cards) }];
  });
}

/** Decks in files the user chose, in any order. Throws on a broken file. */
export function parseDeckFiles(files: readonly TextFile[]): LoadedDeck[] {
  const isCsv = ({ name }: TextFile) => name.toLowerCase().endsWith('.csv');
  const csv = files.filter(isCsv);
  const names = new Map(
    csv.flatMap((file) => parseCatalogue(file.text)).map(({ id, name }) => [id, name]),
  );
  const decks = csv.flatMap(({ name, text: content }) => {
    const deck = parseDeckFileName(name);
    if (!deck) return [];
    const file = { name: deck.file, text: content };
    return [{ id: deck.id, name: names.get(deck.id), ...parseDeckCards(content), file }];
  });
  const json = parseJson(files.filter((file) => !isCsv(file)).map((file) => file.text));
  // An exported deck may have only cards without a video.
  return [...json, ...decks].filter(
    ({ cards, incomplete }) => Object.keys({ ...cards, ...incomplete }).length > 0,
  );
}
