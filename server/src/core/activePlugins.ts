/** Whether one of these plugins is in the `PLUGINS` setting, written as `loadPlugins` reads it. */
export const hasPlugin = (active: string[], ...ids: string[]): boolean =>
  active.some((name) => ids.includes(name.trim().toLowerCase()));

/** Whether this server has a library that can be shared with another device (ADR-0015). */
export const hasLibrary = (active: string[]): boolean => hasPlugin(active, 'melodiq', 'tabletop');
