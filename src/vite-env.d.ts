/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** This build, set by `vite.config.ts`: `1.6.0+57 (21877518)`, 57 commits after the release 1.6.0. */
declare const __APP_VERSION__: string;

/** When the commit of this build was made (ISO 8601); empty when it was built without git. */
declare const __APP_BUILD_DATE__: string;

/** What changed since the last release, from `changelog.d/` when the app was built (`vite.config.ts`). */
declare module 'virtual:unreleased-changes' {
  const items: import('./lib/whatsNew/releases').ReleaseItem[];
  export default items;
}
