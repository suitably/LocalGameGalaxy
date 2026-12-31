/**
 * Cards the lists do not have, entered by the user, and the report for everyone else
 * [ID: GAME-TUNETRACE-ADDITIONS]
 */
import { publicAppLink } from '../../../lib/publicAppUrl';
import { cardNumber } from './cards';
import { youtubeUrl } from './corrections';
import { appendCsvRow, csvRecords, editCsv, emptyCsv } from './csv';
import { parseDeckCsv } from './deckFiles';
import { DECK_SOURCE_URL } from './deckSource';
import type { AddedCard, Deck, DeckAdditions, Song } from './types';

export const songOfCard = ({ deck, number, region, song }: AddedCard): Song => ({
  ...song,
  added: { deck, number, region },
});

const byDeck = (added: readonly AddedCard[]): Map<string, AddedCard[]> => {
  const groups = new Map<string, AddedCard[]>();
  for (const card of added) groups.set(card.deck, [...(groups.get(card.deck) ?? []), card]);
  return groups;
};

/** The decks with the added cards; a card the list has by now wins. */
export function mergeAdded(decks: readonly Deck[], added: readonly AddedCard[]): Deck[] {
  const groups = byDeck(added);
  const cardsOf = (id: string): Deck['cards'] =>
    Object.fromEntries((groups.get(id) ?? []).map((card) => [card.number, songOfCard(card)]));
  const listed = new Set(decks.map(({ id }) => id));
  const own = [...groups].filter(([id]) => !listed.has(id));
  return [
    ...decks.map((deck) =>
      groups.has(deck.id) ? { ...deck, cards: { ...cardsOf(deck.id), ...deck.cards } } : deck,
    ),
    ...own.map(([id, [{ deckName }]]) => ({
      id,
      name: deckName,
      cards: cardsOf(id),
      isOwn: true,
    })),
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
  URL: youtubeUrl(youtubeId),
});
/** The lists write "12", not "00012". */
const cardCell = ({ number }: AddedCard) => String(Number(number));

const REPORT_COLUMNS = ['Card#', 'Title', 'Artist', 'Year', 'URL'];
const NEW_FILE = emptyCsv([...REPORT_COLUMNS, 'Hashed Info', 'Youtube-Title']);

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

/** The new cards, for the people who keep the collection; so in English. */
export function additionsText(additions: readonly DeckAdditions[]): {
  title: string;
  body: string;
} {
  const sections = additions.flatMap(({ deck, name, region, isNew, cards }) => [
    `### ${name} (\`${deck}\`)`,
    '',
    ...(isNew && region
      ? [
          `New edition: file \`${deckFileName(region, deck)}\`, with a line in \`playlists.csv\`.`,
          '',
        ]
      : []),
    '```csv',
    cards
      .reduce(
        (csv, card) => appendCsvRow(csv, { 'Card#': cardCell(card), ...songCells(card.song) }),
        emptyCsv(REPORT_COLUMNS),
      )
      .trimEnd(),
    '```',
    '',
  ]);
  const by = `Added by a player in [TuneTrace](${publicAppLink('games/tunetrace')}).`;
  return { title: reportTitle(additions), body: [...sections, by].join('\n') };
}

/** GitHub refuses addresses of more than about 8000 characters. */
const MAX_URL = 7500;

const issueUrl = (additions: readonly DeckAdditions[]) =>
  `${DECK_SOURCE_URL}/issues/new?${new URLSearchParams(additionsText(additions))}`;

const withCard = (additions: readonly DeckAdditions[], deck: DeckAdditions, card: AddedCard) => {
  const last = additions.at(-1);
  return last?.deck === deck.deck
    ? [...additions.slice(0, -1), { ...last, cards: [...last.cards, card] }]
    : [...additions, { ...deck, cards: [card] }];
};

/** Filled-in GitHub issues that hold all cards together; several when one address is too short. */
export function additionIssueUrls(additions: readonly DeckAdditions[]): string[] {
  const reports: DeckAdditions[][] = [];
  for (const deck of additions) {
    for (const card of deck.cards) {
      const longer = withCard(reports.at(-1) ?? [], deck, card);
      if (reports.length && issueUrl(longer).length <= MAX_URL)
        reports[reports.length - 1] = longer;
      else reports.push(withCard([], deck, card));
    }
  }
  return reports.map(issueUrl);
}
