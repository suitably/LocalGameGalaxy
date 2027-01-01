/**
 * Everything the user changed in one deck, and the report for everyone else
 * [ID: GAME-TUNETRACE-CHANGES]
 */
import { additionsText, cardsAsCsv } from './additions';
import {
  correctedCells,
  correctionId,
  decksOfSong,
  songOfCorrection,
  tableRow,
} from './corrections';
import { issueUrls, reportedBy, type ReportText } from './issueUrls';
import type { AddedCard, Correction, Deck, DeckChanges, OwnChanges, RemovedCard } from './types';

type Parts = Pick<DeckChanges, 'corrections' | 'cards' | 'removals'>;

const byNumber = (a: { number: string }, b: { number: string }) =>
  Number(a.number) - Number(b.number);

/** What of `own` changes `deck`, which already has it applied. */
export function changesOf(deck: Deck, own: OwnChanges): DeckChanges {
  const corrected = new Set(
    Object.values(deck.cards).flatMap(({ original }) => (original ? [correctionId(original)] : [])),
  );
  const cards = own.added
    .filter((card) => card.deck === deck.id && deck.cards[card.number]?.added)
    .sort(byNumber);
  const region = cards.find((card) => card.region)?.region;
  // Like `additionsFor`: without a region a new deck has no file name in the collection.
  const isHomemade = Boolean(deck.isOwn && !region);
  return {
    deck: deck.id,
    name: deck.name ?? deck.id,
    region,
    isNew: Boolean(deck.isOwn),
    corrections: own.corrections.filter(({ id }) => corrected.has(id)),
    cards: isHomemade ? [] : cards,
    removals: own.removals
      .flatMap((removal) => {
        const song = deck.removed?.[removal.number];
        return removal.deck === deck.id && song ? [{ ...removal, song }] : [];
      })
      .sort(byNumber),
  };
}

export const allChanges = ({
  corrections,
  cards,
  removals,
}: Parts): Array<Correction | AddedCard | RemovedCard> => [...corrections, ...cards, ...removals];

/** The changes that no pull request has yet. */
export function unsentChanges(changes: DeckChanges): DeckChanges {
  const cards = changes.cards.filter(({ sent }) => !sent);
  // A card in the place of one that was taken out needs that removal, sent before or not.
  const replaced = new Set(cards.map(({ number }) => number));
  return {
    ...changes,
    corrections: changes.corrections.filter(({ sent }) => !sent),
    cards,
    removals: changes.removals.filter(({ sent, number }) => !sent || replaced.has(number)),
  };
}

/** Cards of the deck whose change was submitted. */
export function sentNumbers(deck: Deck, { corrections, cards, removals }: Parts): Set<string> {
  const sent = new Set(corrections.filter((c) => c.sent).map(({ id }) => id));
  const corrected = Object.entries(deck.cards).filter(
    ([, { original }]) => original && sent.has(correctionId(original)),
  );
  // A card in the place of one that was taken out counts itself, not the removal before it.
  const entered = new Map([...removals, ...cards].map((card) => [card.number, card]));
  const others = [...entered.values()].filter((card) => card.sent).map(({ number }) => number);
  return new Set([...corrected.map(([number]) => number), ...others]);
}

/** Names of the other decks of this device in which the corrections change songs too. */
export function otherDecks({ deck, corrections }: DeckChanges, decks: readonly Deck[]): string[] {
  const others = decks.filter(({ id }) => id !== deck);
  const names = corrections.flatMap((correction) =>
    decksOfSong(songOfCorrection(correction), others).map(({ deck: { id, name } }) => name ?? id),
  );
  return [...new Set(names)];
}

const counted = (verb: string, count: number, thing: string) =>
  count ? [`${verb} ${count} ${thing}${count === 1 ? '' : 's'}`] : [];

/** The changes, for the people who keep the collection; so in English. */
export function changesText(changes: DeckChanges, decks: readonly Deck[]): ReportText {
  const { deck, name, corrections, cards, removals } = changes;
  if (!corrections.length && !removals.length) return additionsText([changes]);
  const corrected = corrections.flatMap((correction) => {
    const song = songOfCorrection(correction);
    const where = decksOfSong(song, decks).map(
      ({ deck: { id }, cards: numbers }) => `\`${id}\` ${numbers.join(', ')}`,
    );
    return correctedCells(song).map((cells) => tableRow([where.join('; '), ...cells]));
  });
  const section = (title: string, lines: readonly string[]) =>
    lines.length ? [`**${title}**`, '', ...lines, ''] : [];
  const what = [
    ...counted('correct', corrections.length, 'song'),
    ...counted('add', cards.length, 'card'),
    ...counted('remove', removals.length, 'card'),
  ];
  return {
    title: `${name}: ${what.join(', ')}`,
    body: [
      `### ${name} (\`${deck}\`)`,
      '',
      ...section(
        'Corrected songs',
        corrected.length
          ? ['| Cards | | Now | Correct |', '| --- | --- | --- | --- |', ...corrected]
          : [],
      ),
      ...section('Cards to remove', removals.length ? cardsAsCsv(removals) : []),
      ...section('New cards', cards.length ? cardsAsCsv(cards) : []),
      reportedBy('Changed'),
    ].join('\n'),
  };
}

/** Filled-in GitHub issues that hold all changes together. */
export const changeIssueUrls = (changes: DeckChanges, decks: readonly Deck[]): string[] =>
  issueUrls(allChanges(changes), (items) => {
    const some = new Set(items);
    return changesText(
      {
        ...changes,
        corrections: changes.corrections.filter((item) => some.has(item)),
        cards: changes.cards.filter((item) => some.has(item)),
        removals: changes.removals.filter((item) => some.has(item)),
      },
      decks,
    );
  });
