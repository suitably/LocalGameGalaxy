import { describe, expect, it } from 'vitest';
import { running, settle } from './testing/sealedRoom';

describe('sealed game: moves of a guest around a host change (#2169)', () => {
  /** The host is lost and the standby runs the game, but the guest does not know it yet. */
  async function takenOver() {
    const room = await running();
    const { h, s, g, roles } = room;
    h.stop();
    await roles('s', null, 'h', 's');
    await settle(s, g);
    expect(s.isHost).toBe(true);
    const learn = async () => {
      await roles('s', null, 'h', 'g');
      await settle(s, g);
    };
    return { ...room, learn };
  }

  it('a move counts once when made before the guest knows who runs the game now', async () => {
    const { s, g, learn } = await takenOver();
    g.dispatch({ type: 'MOVE' });
    await settle(s, g);
    expect(s.current?.moves).toBe(1);
    await learn();
    expect([s.current?.moves, g.current?.moves]).toEqual([2, 2]);
    void g.hello();
    await settle(s, g);
    expect(s.current?.moves).toBe(2);
    g.dispatch({ type: 'MOVE' });
    await settle(s, g);
    expect(g.current?.moves).toBe(3);
  });

  it('a repeated tap counts once', async () => {
    const { s, g, learn } = await takenOver();
    g.dispatch({ type: 'MOVE' });
    g.dispatch({ type: 'MOVE' });
    await learn();
    expect(s.current?.moves).toBe(2);
  });

  it('a move the lost host made and mirrored does not count again', async () => {
    const { t, h, s, g, roles } = await running();
    const publish = t.publish.bind(t);
    // The guest never gets the views that show its move.
    t.publish = (channel, msg) => {
      if ((msg as { kind: string }).kind !== 'views') publish(channel, msg);
    };
    g.dispatch({ type: 'MOVE' });
    await settle(h, s, g);
    expect([h.current?.moves, g.current?.moves]).toEqual([2, 1]);
    h.stop();
    t.publish = publish;
    await roles('s', null, 'h', 'sg');
    await settle(s, g);
    expect([s.current?.moves, g.current?.moves]).toEqual([2, 2]);
  });

  it('a move of the standby to the lost host counts once it runs the game', async () => {
    const { h, s, g, roles } = await running();
    h.stop();
    s.dispatch({ type: 'MOVE' });
    await settle(s, g);
    expect(s.current?.moves).toBe(1);
    await roles('s', null, 'h', 'sg');
    await settle(s, g);
    expect([s.current?.moves, g.current?.moves]).toEqual([2, 2]);
  });
});
