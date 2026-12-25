import type { Hono } from 'hono';
import type { GalaxyPlugin, ServerConfig, HonoEnv } from './types';
import { relayPlugin } from '../plugins/relay';
import { melodiqPlugin } from '../plugins/melodiq';
import { tabletopPlugin } from '../plugins/tabletop';
import { notesPlugin } from '../plugins/notes';
import { drawPotPlugin } from '../plugins/drawpot';

const ALL_PLUGINS: Record<string, GalaxyPlugin> = {
  relay: relayPlugin,
  melodiq: melodiqPlugin,
  tabletop: tabletopPlugin,
  notes: notesPlugin,
  drawpot: drawPotPlugin,
};

const activePlugins = new Set<GalaxyPlugin>();

/** Lets the loaded plugins save their state before the server ends. */
export function destroyPlugins(): void {
  for (const plugin of activePlugins) plugin.destroy?.();
}

export async function loadPlugins(
  app: Hono<HonoEnv>,
  config: ServerConfig,
): Promise<GalaxyPlugin[]> {
  const loaded: GalaxyPlugin[] = [];

  for (const pluginId of config.activePlugins) {
    const plugin = ALL_PLUGINS[pluginId.trim().toLowerCase()];
    if (plugin) {
      console.log(`[Plugin] Initializing "${plugin.name}" (${plugin.version})...`);
      await plugin.init(app, config);
      loaded.push(plugin);
      activePlugins.add(plugin);
    } else {
      console.warn(`[Plugin] Unknown plugin requested: "${pluginId}"`);
    }
  }

  return loaded;
}
