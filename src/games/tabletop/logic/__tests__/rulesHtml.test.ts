/**
 * #2193: rules text of a game file. DOMPurify does not work in happy-dom (it reads every node name
 * as empty), so these tests cover our rules only; `npm run e2e:smoke` opens such a file in Chromium.
 */
// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { RULES_HTML_CONFIG, secureLink } from '../rulesHtml';

function link(attributes: Record<string, string>) {
  const a = document.createElement('a');
  for (const [name, value] of Object.entries(attributes)) a.setAttribute(name, value);
  secureLink(a);
  return Object.fromEntries(a.getAttributeNames().map((name) => [name, a.getAttribute(name)]));
}

describe('rules text of a game file', () => {
  it('keeps no attribute but the address of a link', () => {
    expect(RULES_HTML_CONFIG.ALLOWED_ATTR).toEqual(['href']);
    expect(RULES_HTML_CONFIG.ALLOW_DATA_ATTR).toBe(false);
    expect(RULES_HTML_CONFIG.ALLOW_ARIA_ATTR).toBe(false);
  });

  it.each(['https://example.org/r', 'http://example.org/r'])('opens %s in a new tab', (href) => {
    expect(link({ href })).toEqual({ href, target: '_blank', rel: 'noopener noreferrer' });
  });

  it.each(['/settings', '#top', '', '//example.org', 'mailto:a@example.org', 'tel:110', 'data:,x'])(
    'drops the address "%s"',
    (href) => expect(link({ href })).toEqual({}),
  );

  // On an https page the browser resolves these like a relative address, into the app.
  it.each(['https:settings', 'https:/settings', 'HTTP:/settings', 'https://'])(
    'drops the incomplete address "%s"',
    (href) => expect(link({ href })).toEqual({}),
  );

  it('leaves elements without an address alone', () => {
    expect(link({})).toEqual({});
  });
});
