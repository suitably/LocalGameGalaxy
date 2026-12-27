/**
 * What a problem report says [ID: LIB-FEEDBACK-REPORT]: the text of an issue sent for the user, and the address of
 * GitHub's issue form with the same fields filled in (`.github/ISSUE_TEMPLATE/bug.yml`,
 * `feature.yml`; the ids and headings must match). Pure: no DOM, no storage.
 */

/** Where reports go when the user submits them on GitHub. */
const FEEDBACK_REPOSITORY = 'suitably/LocalGameGalaxy';

export const REPORT_KINDS = ['problem', 'idea'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export interface ReportDraft {
  kind: ReportKind;
  title: string;
  text: string;
}

/** What the app adds to the user's words. */
export interface ReportContext {
  version: string;
  /** Page of the app, from `reportScreen`. */
  screen: string;
  /** Kind of device, from `reportDevice`. */
  device: string;
}

/** Limits of the fields. A Melodiq host cuts relayed reports at 200 and 5000 characters. */
export const REPORT_TITLE_MAX = 200;
export const REPORT_TEXT_MAX = 4500;

/** GitHub serves addresses up to about 8 KiB; stay well below. */
export const REPORT_URL_MAX = 7000;
const CUT_NOTE = '\n\n[shortened, please paste the rest]';

const FORMS: Record<ReportKind, { template: string; field: string; heading: string }> = {
  problem: { template: 'bug.yml', field: 'what', heading: 'What happened' },
  idea: { template: 'feature.yml', field: 'problem', heading: 'What do you want to do' },
};

/**
 * The page a report is about: the first two parts of the path. Everything after them, the query
 * and the fragment can hold what opens a room or a draw pot, and reports are public.
 */
export function reportScreen(pathname: string): string {
  return `/${pathname.split('/').filter(Boolean).slice(0, 2).join('/')}`;
}

export function reportDevice(touch: boolean, nativeApp: boolean): string {
  return `${touch ? 'Phone or tablet' : 'Desktop'} (${nativeApp ? 'app' : 'browser'})`;
}

const CRASH_STACK_LINES = 8;

/**
 * Report of a crashed screen for the user to complete and send. Addresses lose their origin (it may
 * be a private server), query and fragment (they can open a room): reports are public.
 */
export function crashReport(component: string, error: Error | null): ReportDraft {
  const name = error?.name ?? 'Error';
  const stack = (error?.stack ?? '')
    .split('\n')
    .filter((line) => !error?.message || !line.includes(error.message))
    .slice(0, CRASH_STACK_LINES);
  const text = [
    `The app crashed in "${component}".`,
    '',
    `${name}: ${error?.message ?? ''}`,
    ...stack,
  ]
    .join('\n')
    .replace(/\b(?:https?|wss?|capacitor):\/\/[^\s/?#)]+/g, '')
    .replace(/[?#][^\s:)]*/g, '');
  return {
    kind: 'problem',
    title: `Crash in ${component}: ${name}`.slice(0, REPORT_TITLE_MAX),
    text: text.slice(0, REPORT_TEXT_MAX),
  };
}

/** Issue text like GitHub renders the filled-in form: one `###` section per field. */
export function reportBody({ kind, text }: ReportDraft, context: ReportContext): string {
  const sections = [
    [FORMS[kind].heading, text.trim()],
    ['Screen', context.screen],
    ['Version', context.version],
    ['Device', context.device],
  ];
  return sections.map(([heading, value]) => `### ${heading}\n\n${value}`).join('\n\n');
}

/**
 * Address of the filled-in issue form. A text that makes it too long is cut with a note
 * (`shortened`); the caller hands the user the full text to paste.
 */
export function reportFormUrl(
  { kind, title, text }: ReportDraft,
  { screen, version, device }: ReportContext,
): { url: string; shortened: boolean } {
  const form = FORMS[kind];
  const build = (value: string) => {
    // URLSearchParams also survives half an emoji, where encodeURIComponent throws.
    const query = new URLSearchParams({
      template: form.template,
      title: title.trim(),
      [form.field]: value,
      screen,
      version,
      device,
    });
    return `https://github.com/${FEEDBACK_REPOSITORY}/issues/new?${query}`;
  };
  const full = build(text.trim());
  if (full.length <= REPORT_URL_MAX) return { url: full, shortened: false };

  const characters = Array.from(text.trim());
  const cut = (length: number) => build(characters.slice(0, length).join('') + CUT_NOTE);
  let fits = 0;
  let tooLong = characters.length;
  while (tooLong - fits > 1) {
    const middle = Math.floor((fits + tooLong) / 2);
    if (cut(middle).length <= REPORT_URL_MAX) fits = middle;
    else tooLong = middle;
  }
  return { url: cut(fits), shortened: true };
}
