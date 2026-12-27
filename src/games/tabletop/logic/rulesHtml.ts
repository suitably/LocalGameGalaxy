import DOMPurify, { type Config } from 'dompurify';

/** No `style` or `class`: with them the text could leave the dialog and load images (#2193). */
export const RULES_HTML_CONFIG: Config = {
  ALLOWED_TAGS: [
    ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'ul', 'ol', 'li'],
    ...['strong', 'em', 'b', 'i', 'u', 's', 'a', 'span', 'blockquote', 'code', 'pre'],
    ...['table', 'thead', 'tbody', 'tr', 'th', 'td'],
  ],
  ALLOWED_ATTR: ['href'],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
};

/**
 * True for a complete http(s) address; a relative one would point into the app. The slashes count:
 * on an https page the browser resolves `https:/settings` into the app, while `new URL` accepts it.
 */
function isWebAddress(href: string): boolean {
  return /^https?:\/\/[^/\\]/i.test(href);
}

/** Links open in a new tab, so they never replace the running table; other targets are dropped. */
export function secureLink(node: Element): void {
  const href = node.getAttribute('href');
  if (href === null) return;
  if (!isWebAddress(href)) {
    node.removeAttribute('href');
    return;
  }
  node.setAttribute('target', '_blank');
  node.setAttribute('rel', 'noopener noreferrer');
}

let purifier: typeof DOMPurify | undefined;

/** The rules text of a game file as safe HTML: structure and web links only, no styling. */
export function sanitizeRulesHtml(html: string): string {
  if (!purifier) {
    // An instance of its own: hooks on the default one would apply to every caller.
    purifier = DOMPurify(window);
    purifier.addHook('afterSanitizeAttributes', secureLink);
  }
  return purifier.sanitize(html, RULES_HTML_CONFIG);
}
