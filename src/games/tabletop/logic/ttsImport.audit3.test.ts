import { describe, expect, it } from 'vitest';
import { assignSeats } from './ttsFidelity';
import { decodeLuaString, parseLua } from './luaValues';
import { genericForEntries } from './luaControl';
import { LuaScope } from './luaValues';
import { parseTtsSaveFile } from './ttsParser';
import type { TTSObjectState } from './ttsTypes';
import type { ForGenericStatement } from 'luaparse';

const obj = (GUID: string, Name: string, more: Partial<TTSObjectState> = {}) =>
  ({
    GUID,
    Name,
    Transform: {
      posX: 0,
      posY: 1,
      posZ: 0,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
    },
    ...more,
  }) as TTSObjectState;

describe('TTS import (audit3)', () => {
  it('LX-1: a fog colour beyond maxPlayers gets no seat', () => {
    const hands = [
      obj('h1', 'HandTrigger', { FogColor: 'White' }),
      obj('h2', 'HandTrigger', { FogColor: 'Brown' }),
    ];
    const seats = assignSeats(hands, 2, ['Red']);
    expect(seats.byColor.get('Red')).toBeUndefined();
  });

  it('LX-2: Lua decimal and hex escapes are decoded', () => {
    expect(decodeLuaString("'\\65\\x42'")).toBe('AB');
  });

  it('LX-3: pairs/ipairs skip nil table entries', () => {
    const chunk = parseLua(
      'for k, v in pairs({a = nil, b = 1}) do end for i, v in ipairs({nil, 2}) do end',
    );
    const [p, ip] = chunk!.body as ForGenericStatement[];
    expect(genericForEntries(p, new LuaScope())?.length).toBe(1);
    expect(genericForEntries(ip, new LuaScope())?.length).toBe(0);
  });

  it('LX-4: States of a repeated GUID go to the widget of that object', () => {
    const game = parseTtsSaveFile({
      SaveName: 'dup',
      ObjectStates: [
        obj('dup', 'Figurine_Custom'),
        obj('dup', 'Figurine_Custom', {
          States: { '2': obj('s2', 'Figurine_Custom') },
        }),
      ],
    });
    expect(game.widgets['dup'].states).toBeUndefined();
    expect(game.widgets['dup~2'].states?.length).toBe(2);
  });
});
