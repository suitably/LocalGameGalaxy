/**
 * Cards the lists do not have, entered by the user, and the report for everyone else
 * [ID: GAME-TUNETRACE-ADDITIONS]
 */
import { cardNumber } from './cards';
import { youtubeUrl } from './corrections';
import { appendCsvRow, csvRecords, editCsv, emptyCsv, toCsv } from './csv';
import { parseDeckCsv } from './deckFiles';
import { issueUrls, reportedBy, type ReportText } from './issueUrls';
import type { AddedCard, CreatedDeck, Deck, DeckAdditions, Song } from './types';

export const songOfCard = ({ deck, number, region, song }: AddedCard): Song => ({
  ...song,
  added: { deck, number, region },
});

const byDeck = (added: readonly AddedCard[]): Map<string, AddedCard[]> => {
  const groups = new Map<string, AddedCard[]>();
  for (const card of added) groups.set(card.deck, [...(groups.get(card.deck) ?? []), card]);
  return groups;
};

/** The decks with the added cards and the created ones; a card the list has by now wins. */
export function mergeAdded(
  decks: readonly Deck[],
  added: readonly AddedCard[],
  created: readonly CreatedDeck[] = [],
): Deck[] {
  const groups = byDeck(added);
  const cardsOf = (id: string): Deck['cards'] =>
    Object.fromEntries((groups.get(id) ?? []).map((card) => [card.number, songOfCard(card)]));
  const listed = new Set(decks.map(({ id }) => id));
  const started = new Set(created.map(({ id }) => id));
  const own = [
    ...created,
    ...[...groups].flatMap(([id, [{ deckName: name }]]) => (started.has(id) ? [] : [{ id, name }])),
  ].filter(({ id }) => !listed.has(id));
  return [
    ...decks.map((deck) =>
      groups.has(deck.id) ? { ...deck, cards: { ...cardsOf(deck.id), ...deck.cards } } : deck,
    ),
    ...own.map((deck) => ({ ...deck, cards: cardsOf(deck.id), isOwn: true })),
  ];
}

/**
 * What the collection can take: cards its list does not have. A deck without a list here needs a
 * region for its file name, which the short codes of self-made cards do not have.
 */
export function additionsFor(decks: readonly Deck[], added: readonly AddedCard[]): DeckAdditions[] {
  return [...byDeck(added)].flatMap(([deck, all]) => {
    const list = decks.find(({ id }) => id === deck);
    const region = all.find((card) => card.region)?.region;
    const cards = all.filter(({ number }) => !list?.cards[number]);
    if (!cards.length || (!list && !region)) return [];
    return [{ deck, name: list?.name ?? all[0].deckName, region, isNew: !list, cards }];
  });
}

/** The additions with only the cards `keep` wants. */
export const filterCards = (
  additions: readonly DeckAdditions[],
  keep: (card: AddedCard) => boolean,
): DeckAdditions[] =>
  additions
    .map((addition) => ({ ...addition, cards: addition.cards.filter(keep) }))
    .filter(({ cards }) => cards.length > 0);

/** How the collection names the file of a deck. */
export const deckFileName = (region: string, deck: string): string =>
  deck === region ? `hitster-${region}.csv` : `hitster-${region}-${deck}.csv`;

/** Title, artist, year and link in the columns of the collection. */
const songCells = ({ title, artist, year = '', youtubeId }: Song) => ({
  Title: title,
  Artist: artist,
  Year: year,
  // The lists have cards without a video.
  URL: youtubeId && youtubeUrl(youtubeId),
});
/** The lists write "12", not "00012". */
const cardCell = ({ number }: Pick<AddedCard, 'number'>) => String(Number(number));

const REPORT_COLUMNS = ['Card#', 'Title', 'Artist', 'Year', 'URL'];
const FILE_COLUMNS = [...REPORT_COLUMNS, 'Hashed Info', 'Youtube-Title'];
const NEW_FILE = emptyCsv(FILE_COLUMNS);

/** A deck file from nothing but the cards, without what the collection knows about the videos. */
export const newDeckCsv = (cards: ReadonlyArray<Pick<AddedCard, 'number' | 'song'>>): string =>
  toCsv(
    FILE_COLUMNS,
    cards.map((card) => ({ 'Card#': cardCell(card), ...songCells(card.song) })),
  );

/** What YouTube says about a video, as the collection keeps it; empty when it does not tell. */
export interface VideoInfo {
  title: string;
  hash: string;
}

/**
 * The deck file with the cards added; an empty `csv` becomes a new file. `base` is the
 * collection's own file when `csv` already holds cards of the user: a card the collection has
 * stays, one that is only in the user's open pull request is brought up to date.
 */
export function addToDeckCsv(
  csv: string,
  base: string,
  cards: readonly AddedCard[],
  videos: ReadonlyMap<string, VideoInfo>,
): string {
  const listed = parseDeckCsv(base);
  return cards
    .filter(({ number }) => !listed[number])
    .reduce((file, card) => {
      const video = videos.get(card.song.youtubeId);
      const cells = {
        ...songCells(card.song),
        'Hashed Info': video?.hash ?? '',
        'Youtube-Title': video?.title ?? '',
      };
      let isThere = false;
      const edited = editCsv(file, (row) => {
        if (cardNumber(row['Card#'] ?? '') !== card.number) return null;
        isThere = true;
        // YouTube not answering is no reason to drop what is known about the same video.
        const isNews = ([name, value]: [string, string]) =>
          value !== row[name] && (value !== '' || row.URL !== cells.URL);
        return Object.fromEntries(Object.entries(cells).filter(isNews));
      });
      return isThere ? edited : appendCsvRow(file, { 'Card#': cardCell(card), ...cells });
    }, csv || NEW_FILE);
}

export const CATALOGUE_HEADER = emptyCsv(['File', 'Game']);

/** `playlists.csv` with a line for each new edition. */
export const addToCatalogue = (csv: string, decks: ReadonlyArray<{ file: string; name: string }>) =>
  decks.reduce(
    (text, { file, name }) =>
      csvRecords(text).some((row) => row.File === file)
        ? text
        : appendCsvRow(text, { File: file, Game: name }),
    csv,
  );

function reportTitle(additions: readonly DeckAdditions[]): string {
  const [{ name, isNew, cards }] = additions;
  if (additions.length > 1) return `Add cards to ${additions.length} decks`;
  if (isNew) return `Add ${name}`;
  return cards.length > 1
    ? `Add ${cards.length} cards to ${name}`
    : `Add card ${cardCell(cards[0])} to ${name}`;
}

/** Cards as a block of lines in a report, in the columns of the collection. */
export const cardsAsCsv = (cards: ReadonlyArray<Pick<AddedCard, 'number' | 'song'>>): string[] => [
  '```csv',
  cards
    .reduce(
      (csv, card) => appendCsvRow(csv, { 'Card#': cardCell(card), ...songCells(card.song) }),
      emptyCsv(REPORT_COLUMNS),
    )
    .trimEnd(),
  '```',
];

/** The new cards, for the people who keep the collection; so in English. */
export function additionsText(additions: readonly DeckAdditions[]): ReportText {
  const sections = additions.flatMap(({ deck, name, region, isNew, cards }) => [
    `### ${name} (\`${deck}\`)`,
    '',
    ...(isNew && region
      ? [
          `New edition: file \`${deckFileName(region, deck)}\`, with a line in \`playlists.csv\`.`,
          '',
        ]
      : []),
    ...cardsAsCsv(cards),
    '',
  ]);
  return { title: reportTitle(additions), body: [...sections, reportedBy('Added')].join('\n') };
}

/** Filled-in GitHub issues that hold all cards together. */
export const additionIssueUrls = (additions: readonly DeckAdditions[]): string[] =>
  issueUrls(
    additions.flatMap(({ cards }) => cards),
    (some) => additionsText(filterCards(additions, (card) => some.includes(card))),
  );
