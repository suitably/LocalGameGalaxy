/**
 * TV side of a network screen [ID: HOOK-MELODIQ-TV-SCREEN-LINK]
 *
 * On `/games/melodiq/tv?role=screen&party=…` the TV joins the host's WebRTC party as a screen
 * (`logic/tvScreen.ts`): it never sings and never sends commands, it only takes the TV control
 * messages the host sends (plus a local song's file chunks, `onMediaChunk`) and reports
 * `TV_READY`, `SONG_ENDED` and `MEDIA_ACK`. The link reconnects by itself
 * (`useWebRTCClient`); `TV_READY` after every connect makes the host send its state again.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { followMovedHost, useWebRTCClient } from '../../../lib/webrtc';
import { screenDeviceId } from '../../../lib/webrtc/logic/screenPeer';
import { generateUUID } from '../../../lib/uuid';
import { parseGameUrlParams } from '../../../modules/sharing';
import { resolveTrackerUrls } from '../logic/clientProfile';
import {
  encodeTvScreenFrames,
  parseMelodiqScreenRoute,
  readTvScreenMediaFrame,
  TvScreenFrameReader,
} from '../logic/tvScreen';
import { readScreenPass } from '../logic/screenPass';
import type { TvControlMessage } from '../logic/syncChannels';

/** Identity name of a screen; the host keeps screens out of every player list. */
const SCREEN_NAME = 'TV';

type TvScreenLinkState =
  | { kind: 'none' }
  | { kind: 'connecting'; partyId: string }
  | { kind: 'connected'; partyId: string };

export function useTvScreenLink(
  onMessage: (type: string, payload?: unknown) => void,
  onMediaChunk: (chunk: ArrayBuffer) => void,
) {
  const screen = useMemo(() => parseMelodiqScreenRoute(parseGameUrlParams()), []);
  const [pass] = useState(() => readScreenPass());
  const [trackerUrls] = useState(() => resolveTrackerUrls(window.location.search));
  const [deviceId] = useState(() => screenDeviceId(generateUUID()));
  const getIdentity = useCallback(() => ({ name: SCREEN_NAME, hue: 0, deviceId }), [deviceId]);

  const onMessageRef = useRef(onMessage);
  const onMediaChunkRef = useRef(onMediaChunk);
  useEffect(() => {
    onMessageRef.current = onMessage;
    onMediaChunkRef.current = onMediaChunk;
  }, [onMessage, onMediaChunk]);
  const readerRef = useRef(new TvScreenFrameReader());
  const handleWire = useCallback((raw: unknown) => {
    const chunk = readTvScreenMediaFrame(raw);
    if (chunk) {
      onMediaChunkRef.current(chunk);
      return;
    }
    const message = readerRef.current.read(raw);
    if (message) onMessageRef.current(message.type, message.payload);
  }, []);

  const { isConnected, sendData } = useWebRTCClient(screen?.partyId ?? null, trackerUrls, {
    autoConnect: screen !== null,
    onMessage: handleWire,
    getIdentity,
    onHostMoved: (code) => followMovedHost(screen?.partyId ?? null, code),
  });

  const send = useCallback(
    (message: TvControlMessage) => {
      if (!screen) return;
      for (const frame of encodeTvScreenFrames(message, generateUUID())) sendData(frame);
    },
    [screen, sendData],
  );

  useEffect(() => {
    if (!isConnected) return;
    readerRef.current = new TvScreenFrameReader(); // chunks of the old link never complete
    send({ type: 'TV_READY', payload: { pass } });
  }, [isConnected, send, pass]);

  const state: TvScreenLinkState = !screen
    ? { kind: 'none' }
    : { kind: isConnected ? 'connected' : 'connecting', partyId: screen.partyId };
  return { state, send };
}
