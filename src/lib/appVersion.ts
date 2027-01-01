/**
 * Which build this is [ID: LIB-APP-VERSION]. `vite.config.ts` writes it into `index.html` and not into
 * the code: a script that names the commit gets a new file name with every deploy, and so does every
 * chunk that imports it (#2593).
 */
const meta = (page: Document, name: string): string =>
  page.querySelector(`meta[name="${name}"]`)?.getAttribute('content') ?? '';

/** `1.6.0+57 (21877518)`: 57 commits after the release 1.6.0. Empty when the page does not say. */
export const appVersion = (page: Document = document): string => meta(page, 'app-version');

/** When the commit of this build was made (ISO 8601); empty when it was built without git. */
export const appBuildDate = (): string => meta(document, 'app-build-date');
