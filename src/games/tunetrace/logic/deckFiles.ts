/**
 * Reads decks from the CSV files of the online collection and from TuneTrace's JSON files
 * [ID: GAME-TUNETRACE-DECK-FILES]
 */
import { getYouTubeVideoId } from '../../../modules/youtube';
import { cardNumber, deckId } from './cards';
import { csvRecords } from './csv';
import type { Deck, DeckOffer, Song } from './types';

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
  const youtubeId = getYouTubeVideoId(text(fields.video));
  if (!title || !youtubeId) return null;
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

/** `hitster-<region>.csv` or `hitster-<region>-<deck>.csv`; null for any other file. */
function parseDeckFileName(file: string): Pick<DeckOffer, 'id' | 'region' | 'file'> | null {
  const match = /^hitster-([a-z]+)(?:-([a-z0-9]+))?\.csv$/.exec(file);
  return match && { id: deckId(match[2] ?? match[1]), region: match[1], file };
}

/** The collection's `playlists.csv`: which decks there are. */
export function parseCatalogue(csv: string): DeckOffer[] {
  return csvRecords(csv).flatMap(({ File: file = '', Game: name = '' }) => {
    const deck = parseDeckFileName(file);
    return deck ? [{ ...deck, name: name || deck.id }] : [];
  });
}

/** The cards of a deck file; those without a usable video are left out. */
export function parseDeckCsv(csv: string): Deck['cards'] {
  return Object.fromEntries(
    csvRecords(csv).flatMap((row) => {
      const number = row['Card#'] ?? '';
      const song = toSong({
        title: row.Title,
        artist: row.Artist,
        year: row.Year,
        type: '',
        video: row.URL,
      });
      return song && NUMBER.test(number) ? [[cardNumber(number), song]] : [];
    }),
  );
}

/** TuneTrace's `songs.json` and `playlists.json`, which only make decks together. */
function parseJson(texts: readonly string[]): Deck[] {
  const rows = texts.flatMap((file) => {
    const data: unknown = JSON.parse(file);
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
    return [{ id: deckId(code), ...(name && { name }), cards: Object.fromEntries(cards) }];
  });
}

interface DeckFile {
  name: string;
  text: string;
}

/** Decks in files the user chose, in any order. Throws on a broken file. */
export function parseDeckFiles(files: readonly DeckFile[]): Deck[] {
  const isCsv = ({ name }: DeckFile) => name.toLowerCase().endsWith('.csv');
  const csv = files.filter(isCsv);
  const names = new Map(
    csv.flatMap((file) => parseCatalogue(file.text)).map(({ id, name }) => [id, name]),
  );
  const decks = csv.flatMap(({ name, text: content }) => {
    const deck = parseDeckFileName(name);
    if (!deck) return [];
    return [{ id: deck.id, name: names.get(deck.id), cards: parseDeckCsv(content) }];
  });
  const json = parseJson(files.filter((file) => !isCsv(file)).map((file) => file.text));
  return [...json, ...decks].filter((deck) => Object.keys(deck.cards).length > 0);
}
