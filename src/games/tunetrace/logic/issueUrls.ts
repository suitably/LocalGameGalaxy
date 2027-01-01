/**
 * Filled-in GitHub issues for the deck collection; the user reads and sends them there
 * [ID: GAME-TUNETRACE-ISSUE-URLS]
 */
import { publicAppLink } from '../../../lib/publicAppUrl';
import { DECK_SOURCE_URL } from './deckSource';

export interface ReportText {
  title: string;
  body: string;
}

/** The last line of a report: where it comes from. */
export const reportedBy = (what: 'Added' | 'Changed' | 'Corrected'): string =>
  `${what} by a player in [TuneTrace](${publicAppLink('games/tunetrace')}).`;

/** GitHub refuses addresses of more than about 8000 characters. */
const MAX_URL = 7500;

export const issueUrl = ({ title, body }: ReportText): string =>
  `${DECK_SOURCE_URL}/issues/new?${new URLSearchParams({ title, body })}`;

/** Issues that hold all of `items` together; several when one address is too short. */
export function issueUrls<T>(
  items: readonly T[],
  textOf: (items: readonly T[]) => ReportText,
): string[] {
  const reports: T[][] = [];
  for (const item of items) {
    const longer = [...(reports.at(-1) ?? []), item];
    if (reports.length && issueUrl(textOf(longer)).length <= MAX_URL)
      reports[reports.length - 1] = longer;
    else reports.push([item]);
  }
  return reports.map((report) => issueUrl(textOf(report)));
}
