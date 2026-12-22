/** Gartic Phone on the room transport with realistic drawings: every message must fit the link. */
import { describe, expect, it } from 'vitest';
import { RoomBlobs, RoomStatePeer, createMemoryTransport } from '../../../modules/room-game';
import { toFrames } from '../../../lib/webrtc/qrLink/chunking';
import { createInitialGarticState, getPlayerTaskForRound } from '../garticEngine';
import type { GarticGameState } from '../types';
import { emptyGarticState, garticRoomAllows, garticRoomReducer } from './garticRoom';
import type { GarticRoomAction } from './garticRoom';
import { garticDrawingRefs } from './garticDrawings';

/** A 150-stroke drawing from `DrawingCanvas` (docs/tasks/SERVERLESS-ROOMS.md). */
const DRAWING_CHARS = 350_000;
const ids = ['h', 'a', 'b', 'c', 'd', 'e'];

describe('Gartic Phone room messages', () => {
  it('fit the direct link in a full 6-player game', () => {
    const memory = createMemoryTransport();
    const tooLarge: number[] = [];
    const transport = {
      subscribe: memory.subscribe,
      publish(channel: string, msg: unknown) {
        const wire = JSON.stringify({ type: 'room', channel, msg });
        if (!toFrames(wire, 'x')) tooLarge.push(wire.length);
        memory.publish(channel, msg);
      },
    };
    const roster = ids.map((id) => ({ id, name: id.toUpperCase(), ready: true }));
    const blobs = ids.map((id, i) => {
      const store = new RoomBlobs({
        transport,
        channel: 'garticphone_ROOM_blobs',
        playerId: id,
        isHost: i === 0,
      });
      store.start();
      return store;
    });
    const peers = ids.map((id, i) => {
      const peer = new RoomStatePeer<GarticGameState, GarticRoomAction>({
        transport,
        channel: 'garticphone_ROOM',
        playerId: id,
        isHost: i === 0,
        reducer: garticRoomReducer,
        authorize: garticRoomAllows,
        initialState:
          i === 0 ? createInitialGarticState('h', 'H', 'ROOM', roster) : emptyGarticState('ROOM'),
        onChange: () => {},
      });
      peer.start();
      return peer;
    });
    peers[0].dispatch({ type: 'restart' });

    for (let round = 0; round < ids.length; round++) {
      peers.forEach((peer, i) => {
        const { taskType } = getPlayerTaskForRound(peer.current.state, ids[i]);
        const content =
          taskType === 'drawing'
            ? blobs[i].put(`{"elements":"${`${ids[i]}${round}`.padEnd(DRAWING_CHARS, 'x')}"}`)
            : 'a cat';
        peer.dispatch({ type: 'stepSubmit', playerId: ids[i], content });
      });
    }

    expect(peers[0].current.state.phase).toBe('reveal');
    expect(tooLarge).toEqual([]);
    // Every device, so also a later host, has every drawing.
    const refs = garticDrawingRefs(peers[0].current.state);
    expect(refs).toHaveLength(18);
    for (const store of blobs) expect(refs.every((ref) => store.get(ref))).toBe(true);
    blobs.forEach((store) => store.stop());
  });
});
