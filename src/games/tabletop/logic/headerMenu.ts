/**
 * Which game-menu entries the running table shows in the global header, in order:
 * the same as in every game, restart and then the rules last (DESIGN.md §6).
 * An entry is offered only when its view passes the callback (host-only entries stay off phones).
 */
export const HEADER_MENU_ENTRIES = [
  { key: 'onBackToLobby', labelKey: 'party.backToLobby' },
  { key: 'onShowOnTv', labelKey: 'games.tabletop.showOnTv' },
  { key: 'onPlayAlong', labelKey: 'games.tabletop.playAlong' },
  { key: 'onShowTableOnly', labelKey: 'games.tabletop.showTableOnly' },
  { key: 'onOpenHelp', labelKey: 'games.tabletop.scripted.help.menu' },
  { key: 'onOpenSettings', labelKey: 'games.tabletop.scripted.settings.title' },
  { key: 'onOpenSaves', labelKey: 'games.tabletop.saves.title' },
  { key: 'onOpenTableSettings', labelKey: 'games.tabletop.editor.table' },
  { key: 'onOpenPlayerFunctions', labelKey: 'games.tabletop.playerFunctions.title' },
  { key: 'onOpenPlayerAreas', labelKey: 'games.tabletop.playerAreas.title' },
  { key: 'onExportJson', labelKey: 'games.tabletop.export_json' },
  { key: 'onEnableLuaScripts', labelKey: 'games.tabletop.lua.enable' },
  { key: 'onDisableLuaScripts', labelKey: 'games.tabletop.lua.disable' },
  { key: 'onOpenLuaLog', labelKey: 'games.tabletop.lua.log_title' },
  { key: 'onRestart', labelKey: 'games.tabletop.restart' },
  { key: 'onOpenRules', labelKey: 'common.how_to_play' },
] as const;

export type HeaderMenuKey = (typeof HEADER_MENU_ENTRIES)[number]['key'];

/** Keys of the entries whose callback is set, in menu order. */
export function headerMenuKeys(
  actions: Partial<Record<HeaderMenuKey, (() => void) | undefined>>,
): HeaderMenuKey[] {
  return HEADER_MENU_ENTRIES.filter(({ key }) => Boolean(actions[key])).map(({ key }) => key);
}
