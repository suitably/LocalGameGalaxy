// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { checkIsInstalled } from '../../plugins/melodiq/services/separator';
import { grantStore } from '../../plugins/share/grants';
import { registerShareLinkRoutes } from '../../plugins/share/linkRoutes';
import { melodiqStateDir } from '../../plugins/melodiq/services/stateDir';
import { hasLibrary, hasPlugin } from '../activePlugins';
import { SERVER_VERSION } from '../version';
import { createHostLinkApp, type HostFacts } from './app';
import { loadHostIdentity } from './identity';
import { startHostLink, type HostLink } from './listener';
import { hostLinkPort } from './settings';
import { trustStore } from './trustStore';

/** Asking for the AI tools starts programs: not on every request. */
const INSTALLED_FOR_MS = 60_000;

function hostFacts(activePlugins: string[]): () => Promise<HostFacts> {
  const songs = hasPlugin(activePlugins, 'melodiq');
  let installed: { value: Promise<boolean>; at: number } | null = null;
  return async () => {
    if (songs && (!installed || Date.now() - installed.at > INSTALLED_FOR_MS)) {
      installed = { value: checkIsInstalled(), at: Date.now() };
    }
    const aiTools = installed ? await installed.value : false;
    return { version: SERVER_VERSION, capabilities: { aiTools } };
  };
}

/**
 * The host link of this server, or null when it is switched off or cannot start. The server goes on
 * without it: nothing else depends on it.
 */
export async function startConfiguredHostLink(activePlugins: string[]): Promise<HostLink | null> {
  const port = hostLinkPort();
  if (port === null) return null;
  try {
    const identity = loadHostIdentity(melodiqStateDir());
    const app = createHostLinkApp(
      trustStore,
      hostFacts(activePlugins),
      (id) => grantStore.get(id),
      // library sharing needs a library
      hasLibrary(activePlugins) ? registerShareLinkRoutes : undefined,
    );
    // a pairing that waits for its confirmation asks briefly, like a stranger
    return await startHostLink(app, identity, port, {
      isKnown: (fingerprint) => trustStore.find(fingerprint) !== null,
    });
  } catch (e: unknown) {
    console.warn(
      `[HostLink] Port ${port} for paired hosts is not open: ${e instanceof Error ? e.message : String(e)}`,
    );
    return null;
  }
}
