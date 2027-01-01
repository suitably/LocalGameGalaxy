/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** What changed since the last release, from `changelog.d/` when the app was built (`vite.config.ts`). */
declare module 'virtual:unreleased-changes' {
  const items: import('./lib/whatsNew/releases').ReleaseItem[];
  export default items;
}
