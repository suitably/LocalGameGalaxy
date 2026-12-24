import { describe, expect, it } from 'vitest';
import bugForm from '../../.github/ISSUE_TEMPLATE/bug.yml?raw';
import featureForm from '../../.github/ISSUE_TEMPLATE/feature.yml?raw';
import {
  REPORT_TEXT_MAX,
  REPORT_TITLE_MAX,
  REPORT_URL_MAX,
  reportBody,
  reportDevice,
  reportFormUrl,
  reportScreen,
  type ReportDraft,
} from './feedbackReport';

const context = { version: '1.5.0', screen: '/games/kniffel', device: 'Desktop (browser)' };
const problem: ReportDraft = { kind: 'problem', title: ' Dice & 50% ', text: ' Ä\n#2 ' };

describe('reportFormUrl', () => {
  it('fills in the form with the words, the version, the screen and the device', () => {
    const { url, shortened } = reportFormUrl(problem, context);
    const { origin, pathname, searchParams } = new URL(url);
    expect(shortened).toBe(false);
    expect(origin + pathname).toBe('https://github.com/suitably/LocalGameGalaxy/issues/new');
    expect(Object.fromEntries(searchParams)).toEqual({
      template: 'bug.yml',
      title: 'Dice & 50%',
      what: 'Ä\n#2',
      ...context,
    });
  });

  it.each([
    ['problem', 'bug.yml', bugForm],
    ['idea', 'feature.yml', featureForm],
  ] as const)('uses the fields and headings of the %s form', (kind, template, form) => {
    const query = new URL(reportFormUrl({ ...problem, kind }, context).url).searchParams;
    expect(query.get('template')).toBe(template);
    const ids = [...form.matchAll(/^ {4}id: (\w+)$/gm)].map((m) => m[1]);
    expect(ids).toEqual([...query.keys()].filter((k) => k !== 'template' && k !== 'title'));
    const labels = [...form.matchAll(/^ {6}label: (.+)$/gm)].map((m) => m[1]);
    const headings = [...reportBody({ ...problem, kind }, context).matchAll(/^### (.+)$/gm)];
    expect(headings.map((m) => m[1])).toEqual(labels);
  });

  it('cuts a text that is too long for an address, never inside a character', () => {
    const text = '🎲'.repeat(REPORT_TEXT_MAX / 2);
    const { url, shortened } = reportFormUrl({ ...problem, text }, context);
    expect(shortened).toBe(true);
    expect(url.length).toBeLessThanOrEqual(REPORT_URL_MAX);
    expect(url.length).toBeGreaterThan(REPORT_URL_MAX - 20);
    const what = new URL(url).searchParams.get('what');
    expect(what).toMatch(/^(🎲)+\n\n\[shortened/u);
  });

  it('survives half an emoji', () => {
    expect(() => reportFormUrl({ ...problem, text: '\ud83c' }, context)).not.toThrow();
  });

  it('stays below the limit with the longest title', () => {
    const title = '🎲'.repeat(REPORT_TITLE_MAX / 2);
    const { url } = reportFormUrl({ kind: 'idea', title, text: 'ä'.repeat(4500) }, context);
    expect(url.length).toBeLessThanOrEqual(REPORT_URL_MAX);
  });
});

describe('reportScreen', () => {
  it.each([
    ['/', '/'],
    ['/party', '/party'],
    ['/games/melodiq/queue', '/games/melodiq'],
    ['/games/drawpot/admin/secret-id', '/games/drawpot'],
    ['/settings/games/kniffel', '/settings/games'],
  ])('%s is reported as %s', (path, screen) => {
    expect(reportScreen(path)).toBe(screen);
  });
});

describe('reportDevice', () => {
  it('names the kind of device only', () => {
    expect(reportDevice(true, true)).toBe('Phone or tablet (app)');
    expect(reportDevice(false, false)).toBe('Desktop (browser)');
  });
});
