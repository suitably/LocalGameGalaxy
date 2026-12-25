import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Box, Typography } from '@mui/material';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { setPhoneHostConnected, setPhoneHostSender } from '../../lib/companion/phoneHostLink';
import { usePhoneConnection } from './hooks/usePhoneConnection';
import { usePhoneClientMessages } from './hooks/usePhoneClientMessages';
import { RemoteHostSettingsModal } from './components/RemoteHostSettingsModal';
import { usePhoneRemoteCommands } from './hooks/usePhoneRemoteCommands';
import { isRemoteCommandName } from './logic/remoteCommands';
import { DEFAULT_CLIENT_ROLE } from './logic/clientRoles';
import { useFeedbackRelay } from './hooks/useFeedbackRelay';
import { PhoneRoomTransportProvider, usePhoneRoomTransport } from './hooks/useMelodiqRoomTransport';
import { usePhoneMicStreaming } from './hooks/usePhoneMicStreaming';
import { loadClientProfile, resolveTrackerUrls, type ClientProfile } from './logic/clientProfile';
import { parseGameUrlParams } from '../../modules/sharing';
import { isPartyRoomCode } from '../../modules/party/logic/partyRoom';
import {
  universalPartyManager,
  getOrCreatePlayerName,
  useFollowPartyLobby,
} from '../../modules/party';
import { useWakeLock } from '../../hooks/useWakeLock';
import { publishClientEngine } from './hooks/clientEngineStore';
import type { ClientRole } from './types';
import { ClientEngineContext, type ClientEngineContextType } from './phoneClientContext';
import { useHostSeat } from '../../modules/party';
import { usePartyRoomParam } from './hooks/usePartyRoomParam';

/** Blocks the phone UI until the link to the host is up. */
const ConnectionOverlay: React.FC<{ message: string }> = ({ message }) => (
  <Box
    sx={{
      position: 'fixed',
      inset: 0,
      bgcolor: 'background.default',
      zIndex: 9999,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      p: 2,
    }}
  >
    <Typography variant="h2" component="h2" sx={{ color: 'text.primary', textAlign: 'center' }}>
      {message}
    </Typography>
  </Box>
);

export const PhoneClientEngine: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const partyId = parseGameUrlParams().get('party');
  const hostsRoom = useHostSeat(usePartyRoomParam('party')) === 'self';
  useFollowPartyLobby(partyId, isPartyRoomCode(partyId));
  const [trackerUrls] = useState<string[]>(() => resolveTrackerUrls(window.location.search));
  const [clientProfile, setClientProfile] = useState<ClientProfile>(() =>
    // joined through the lobby: the party's name and device id, no separate profile
    loadClientProfile(
      isPartyRoomCode(partyId)
        ? { id: universalPartyManager.getMyPlayerId(), name: getOrCreatePlayerName() }
        : null,
    ),
  );
  const [clientRole, setClientRole] = useState<ClientRole>(DEFAULT_CLIENT_ROLE);
  const [isSinging, setSinging] = useState(false);
  const [micOff, setMicOff] = useState(false);
  const micOpen = isSinging && !micOff;
  const [promptedSongId, setPromptedSongId] = useState<string | null>(null);
  const [isHostSettingsOpen, setHostSettingsOpen] = useState(false);

  // Ref so stable callbacks always see the latest profile
  const clientProfileRef = useRef(clientProfile);
  useEffect(() => {
    clientProfileRef.current = clientProfile;
  }, [clientProfile]);

  const updateClientProfile = useCallback((updates: Partial<ClientProfile>) => {
    const next = { ...clientProfileRef.current, ...updates };
    clientProfileRef.current = next;
    storage.setJson(STORAGE_KEYS.CLIENT_PROFILE, next);
    setClientProfile(next);
  }, []);

  const getDeviceId = useCallback(() => clientProfileRef.current.deviceId, []);
  const getIdentity = useCallback(
    () => ({
      name: clientProfileRef.current.name,
      hue: clientProfileRef.current.hue,
      deviceId: clientProfileRef.current.deviceId,
    }),
    [],
  );

  const { handleMessage, isSessionPlaying, activeSongId } = usePhoneClientMessages({
    getDeviceId,
    setClientRole,
    setSinging,
    updateClientProfile,
  });

  const { isConnected, statusMessage, sendData, addMessageListener, resendIdentity } =
    usePhoneConnection(partyId, trackerUrls, { onMessage: handleMessage, getIdentity });

  // Signal connection state for melodiqFetch waitForPhoneHostConnection()
  useEffect(() => {
    setPhoneHostConnected(isConnected);
  }, [isConnected]);

  // Ask for the helper URL on connect (a direct message; the queue comes as room state)
  useEffect(() => {
    if (!isConnected) return;
    const timer = setTimeout(() => sendData({ type: 'helper_config.get' }), 500);
    return () => clearTimeout(timer);
  }, [isConnected, sendData]);

  // Room events (feedback, host settings, …) over the host link; the id is the one the host sees from `identify`
  const roomTransport = usePhoneRoomTransport({
    link: { send: sendData, onMessage: addMessageListener },
    roomId: partyId ?? '',
    selfId: clientProfile.deviceId,
    isConnected,
  });

  // Route feedback through the host (its PAT) while connected
  useFeedbackRelay(roomTransport);

  // Companion API requests (melodiqFetch) go to the host while connected
  useEffect(() => {
    if (!isConnected) return;
    return setPhoneHostSender(sendData);
  }, [isConnected, sendData]);

  const { micFailure, retryMic } = usePhoneMicStreaming({
    isSessionPlaying,
    isSinging: micOpen,
    micDeviceId: clientProfile.micDeviceId,
    micGain: clientProfile.micGain,
    sendData,
  });
  // A locked screen suspends the browser and with it the microphone and the connection.
  useWakeLock(isConnected && isSessionPlaying && micOpen);

  const sendRoomCommand = usePhoneRemoteCommands(roomTransport);
  const sendClientCommand = (command: string, data: Record<string, unknown> = {}) => {
    if (isRemoteCommandName(command)) sendRoomCommand(command, data);
    else if (import.meta.env.DEV)
      console.warn(`[melodiq] unknown remote command dropped: ${command}`);
  };

  // Re-send identity if profile changes while connected
  useEffect(() => {
    if (isConnected && resendIdentity) {
      resendIdentity();
      sendClientCommand('UPDATE_PROFILE', { latency: clientProfile.latency || 0 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sendClientCommand is rebuilt every render; re-send only on these changes
  }, [clientProfile.name, clientProfile.hue, clientProfile.latency, isConnected, resendIdentity]);

  const value: ClientEngineContextType = {
    isConnected,
    statusMessage,
    isSessionPlaying,
    activeSongId,
    sendClientCommand,
    sendClientData: sendData,
    clientProfile,
    isHostSettingsOpen,
    setHostSettingsOpen,
    updateClientProfile,
    clientRole,
    setClientRole,
    isSinging,
    setSinging,
    micOff,
    setMicOff,
    micFailure,
    retryMic,
    promptedSongId,
    setPromptedSongId,
  };
  useEffect(() => publishClientEngine(value));
  useEffect(() => () => publishClientEngine(null), []);

  return (
    <ClientEngineContext.Provider value={value}>
      {/* A phone that now hosts has no host to wait for: `PhoneHostOffer` shows instead */}
      {!isConnected && !hostsRoom && <ConnectionOverlay message={statusMessage} />}
      <PhoneRoomTransportProvider value={roomTransport}>{children}</PhoneRoomTransportProvider>
      {clientRole === 'admin' && <RemoteHostSettingsModal room={roomTransport} />}
    </ClientEngineContext.Provider>
  );
};
