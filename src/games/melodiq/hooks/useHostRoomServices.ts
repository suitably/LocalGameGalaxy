import { useRef, useEffect, useState } from 'react';
import { useRoomEvents } from '../../../modules/room-game/useRoomEvents';
import { submitFeedbackWithLocalPat } from '../../../lib/feedbackSubmit';
import { handleFeedbackEvent, type FeedbackEvent } from '../logic/feedbackRpc';
import { MELODIQ_GAME_KEY, useMelodiqRoomTransport } from './useMelodiqRoomTransport';
import { getRoleForDevice } from '../logic/clientRoles';
import { handleHostSettingsEvent, type HostSettingsEvent } from '../logic/hostSettingsRpc';
import type { HostSettings } from '../types';
import { useMelodiqSettings } from './settingsContextCore';
import { handleLibrarySearchEvent, type LibraryEvent } from '../logic/librarySearch';
import { useSongs } from './useSongsCore';
import type { WebRTCMicManager } from '../audio/WebRTCMicManager';
import { onCompanionSettingsChanged } from '../../../lib/companion/companionSettingsEvents';
import { getHelperToken, getHelperUrl } from '../../../lib/companion/companionSettings';

/**
 * Host side of phone feedback: submits `feedback.submit` room events with the host's own GitHub
 * PAT and answers the sender with `feedback.result` (`no_token` if the host has none).
 */
function useHostFeedback(): void {
  const room = useMelodiqRoomTransport();
  const lastAtRef = useRef(new Map<string, number>());
  useRoomEvents<FeedbackEvent>({
    gameKey: MELODIQ_GAME_KEY,
    roomId: room?.roomId ?? '',
    transport: room?.transport,
    enabled: !!room,
    onEvent: (event, send) => {
      void handleFeedbackEvent(event, {
        submit: submitFeedbackWithLocalPat,
        send,
        now: Date.now,
        lastAt: lastAtRef.current,
        selfId: room?.selfId ?? '',
      });
    },
  });
}

/**
 * Host side of remote host settings: answers `settings.get` / `settings.set` room events from
 * admin phones. The role comes from the transport-stamped `from` only (never from the payload).
 */
function useHostSettingsRpc(): void {
  const room = useMelodiqRoomTransport();
  const { settings, updateSetting } = useMelodiqSettings();
  const settingsRef = useRef(settings);
  const updateRef = useRef(updateSetting);
  useEffect(() => {
    settingsRef.current = settings;
    updateRef.current = updateSetting;
  });

  useRoomEvents<HostSettingsEvent>({
    gameKey: MELODIQ_GAME_KEY,
    roomId: room?.roomId ?? '',
    transport: room?.transport,
    enabled: !!room,
    onEvent: (event, send) => {
      handleHostSettingsEvent(event, {
        getRole: getRoleForDevice,
        getSettings: () => settingsRef.current,
        apply: (patch) => {
          for (const [key, value] of Object.entries(patch)) {
            updateRef.current(key as keyof HostSettings, value as never);
          }
        },
        send,
        selfId: room?.selfId ?? '',
        onDenied: (rpc, role) =>
          console.warn(`[HostSettingsRpc] Denied ${rpc.type} from ${rpc.from} (Role: ${role})`),
      });
    },
  });
}

/** Host side of library search: answers `library.search` room events to the asking phone only. */
function useHostLibrarySearch(): void {
  const room = useMelodiqRoomTransport();
  const { songs } = useSongs();
  const songsRef = useRef(songs);
  useEffect(() => {
    songsRef.current = songs;
  });

  useRoomEvents<LibraryEvent>({
    gameKey: MELODIQ_GAME_KEY,
    roomId: room?.roomId ?? '',
    transport: room?.transport,
    enabled: !!room,
    onEvent: (event, send) => {
      handleLibrarySearchEvent(event, {
        getSongs: () => songsRef.current,
        send,
        selfId: room?.selfId ?? '',
      });
    },
  });
}

/** The host's room event handlers for phones: library search, remote settings and feedback. */
export function useHostRoomServices(): void {
  useHostLibrarySearch();
  useHostSettingsRpc();
  useHostFeedback();
}

interface HelperConfig {
  url: string;
  token: string | null;
}

const readHelperConfig = (): HelperConfig => ({
  url: getHelperUrl(),
  token: getHelperToken() || null,
});

/**
 * Host: tells connected phones about a changed helper URL or token. A phone that joins later asks
 * for it itself (`helper_config.get`, answered per peer by `HostRoomBridge`), so this only
 * fires when the value changes, not on every song or roster change.
 */
export function useHelperConfigBroadcast(manager: WebRTCMicManager | null, isClient: boolean) {
  const [config, setConfig] = useState(readHelperConfig);

  useEffect(() => {
    const refresh = () => {
      const next = readHelperConfig();
      setConfig((prev) => (prev.url === next.url && prev.token === next.token ? prev : next));
    };
    return onCompanionSettingsChanged(refresh);
  }, []);

  useEffect(() => {
    if (isClient || !manager || !config.url) return;
    manager.broadcast({ type: 'helper_config', url: config.url, token: config.token });
  }, [isClient, manager, config]);
}
