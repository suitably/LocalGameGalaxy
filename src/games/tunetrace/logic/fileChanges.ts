/**
 * What the user changed in a deck that came from a file, such as an export: the file does not say
 * it, but the versions the collection's file has had do [ID: GAME-TUNETRACE-FILE-CHANGES]
 */
import { addToDeckCsv } from './additions';
import { cardNumber } from './cards';
import { changedFields, correct, correctionId, isOtherSong } from './corrections';
import { csvRecords } from './csv';
import { parseDeckCards } from './deckFiles';
import type { AddedCard, Deck, Song } from './types';

type Cards = Partial<Record<string, Song>>;
type NumberedSong = Pick<AddedCard, 'number'> & { song: Song };

interface Version {
  text: string;
  cards: Cards;
}

/** The deck as the newest list of the collection and the changes of the user on top of it. */
export interface FoundChanges {
  /** The list; empty when the collection does not have the deck and every card is new. */
  text: string;
  corrections: Array<{ listed: Song; song: Song }>;
  added: NumberedSong[];
  /** Cards to take out, with the song the list has. */
  removed: NumberedSong[];
}

const allCards = ({ cards, incomplete }: Pick<Deck, 'cards' | 'incomplete'>): Cards => ({
  ...incomplete,
  ...cards,
});

/** Somebody may have broken the file for a while; such a version tells nothing. */
function readVersion(text: string): Version[] {
  try {
    return [{ text, cards: allCards(parseDeckCards(text)) }];
  } catch {
    return [];
  }
}

const isSame = (a: Song | undefined, b: Song | undefined) =>
  a && b ? !changedFields(a, b).length : a === b;

const differing = (a: Cards, b: Cards): string[] =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((n) => !isSame(a[n], b[n]));

/** All columns of each card, also those the game does not use. */
const rowsOf = (text: string) =>
  new Map(
    csvRecords(text).map((row) => [
      cardNumber(row['Card#'] ?? ''),
      JSON.stringify(Object.entries(row).sort()),
    ]),
  );

/**
 * Whether most cards that both have are others, or the deck lacks most cards of the list: somebody
 * else entered the edition too. Nobody takes that many cards out.
 */
function isUnrelated(deck: Cards, list: Cards): boolean {
  const listed = Object.keys(list);
  const both = listed.filter((number) => deck[number]);
  const same = both.filter((number) => isSame(deck[number], list[number]));
  return same.length * 2 < both.length || both.length * 2 < listed.length;
}

/**
 * Index of the version the deck was made from: the one with the fewest other songs, then with the
 * fewest other rows. Of equal ones it is the older, so that what the collection changed after it
 * does not look like the user's. The first one is empty, for a deck made from none of the others.
 */
function closest([, ...lists]: readonly Version[], deck: Cards, file: string): number {
  const rows = rowsOf(file);
  const [best] = lists
    .map(({ text, cards }, i) => ({
      index: i + 1,
      cards,
      songs: differing(cards, deck).length,
      others: [...rowsOf(text)].filter(([number, row]) => rows.get(number) !== row).length,
    }))
    .sort((a, b) => a.songs - b.songs || a.others - b.others);
  return !best || isUnrelated(deck, best.cards) ? 0 : best.index;
}

/**
 * Whether the card is as the collection had it before version `base`. That is an old list and no
 * change of the user, unless the deck has something else of the version that replaced it.
 */
function isOutdated(number: string, deck: Cards, versions: readonly Version[], base: number) {
  let last = base - 1;
  while (last >= 0 && !isSame(versions[last].cards[number], deck[number])) last--;
  if (last < 0) return false;
  const after = versions[last + 1].cards;
  return !differing(versions[last].cards, after).some((other) => isSame(after[other], deck[other]));
}

/**
 * `deck` is what the editor shows, `file` the text it was read from, `history` every version of
 * the collection's file, oldest first. What both the user and the collection changed stays as the
 * collection has it, as for a deck that is loaded again.
 */
export function findChanges(deck: Deck, file: string, history: readonly string[]): FoundChanges {
  const versions = ['', ...history].flatMap(readVersion);
  const now = allCards(deck);
  const base = closest(versions, now, file);
  const before = versions[base].cards;
  const { text, cards: list } = versions.at(-1)!;
  const found: FoundChanges = { text, corrections: [], added: [], removed: [] };
  /** Nothing the collection could take, but the user's all the same. */
  const withoutVideo: NumberedSong[] = [];

  const own = differing(now, before).filter((number) => !isOutdated(number, now, versions, base));
  for (const number of own.sort()) {
    const song = now[number];
    const old = before[number];
    const listed = list[number];
    if (isSame(song, listed)) continue;
    if (!listed) {
      if (song && !old) (song.youtubeId ? found.added : withoutVideo).push({ number, song });
    } else if (!song || (old && isOtherSong(song, old))) {
      if (!isSame(old, listed)) continue;
      if (song && !song.youtubeId) continue;
      found.removed.push({ number, song: listed });
      if (song) found.added.push({ number, song });
    } else if (old && !isOtherSong(listed, old)) {
      const merged = correct(listed, { song, listed: old });
      const fixed = { ...merged, youtubeId: merged.youtubeId || listed.youtubeId };
      if (!fixed.youtubeId || isSame(fixed, listed)) continue;
      // A card the list cannot play is entered like a new one.
      if (listed.youtubeId) found.corrections.push({ listed, song: fixed });
      else found.added.push({ number, song: fixed });
    }
  }
  // Taken out on this device, which needs no guess; like `applyRemovals` while the song is listed.
  const known = new Set(found.removed.map(({ number }) => number));
  for (const [number, song] of Object.entries(deck.removed ?? {})) {
    const listed = list[number];
    if (listed && !known.has(number) && correctionId(listed) === correctionId(song))
      found.removed.push({ number, song: listed });
  }
  if (withoutVideo.length)
    found.text = addToDeckCsv(
      text,
      '',
      withoutVideo.map((card) => ({ ...card, deck: deck.id, deckName: '' })),
      new Map(),
    );
  return found;
}

export const countChanges = ({ corrections, added, removed }: FoundChanges): number =>
  corrections.length + added.length + removed.length;
