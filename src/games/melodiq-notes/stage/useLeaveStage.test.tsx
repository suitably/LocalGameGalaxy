// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runBackHandlers } from '../../../lib/backButton';
import { StageEngine } from './engine/StageEngine';
import { fakeSound, song } from './engine/__tests__/fixtures';
import { useLeaveStage } from './useLeaveStage';
import { useStageLifecycle } from './useStageLifecycle';

const returnToLobby = vi.hoisted(() => vi.fn());
vi.mock('../../../modules/party', () => ({ universalPartyManager: { returnToLobby } }));
vi.mock('../../../hooks/useWakeLock', () => ({ useWakeLock: () => undefined }));

const immersive = { requested: false, exit: () => undefined };
function Stage({ engine, roomId }: { engine: StageEngine; roomId: string | null }) {
  const { leaveStage } = useLeaveStage(roomId);
  useStageLifecycle(engine, { leave: leaveStage, immersive });
  const { pathname, search } = useLocation();
  return <p>{pathname + search}</p>;
}

describe('Android back button with a paused song', () => {
  let root: Root;
  let box: HTMLElement;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    returnToLobby.mockClear();
    box = document.createElement('div');
    root = createRoot(box);
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  /** The stage as the only page of the history, as after opening a link. */
  const open = (roomId: string | null) => {
    const engine = new StageEngine(fakeSound());
    engine.loadSong(song());
    engine.start();
    engine.pause();
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/games/melodiq-notes']}>
          <Stage engine={engine} roomId={roomId} />
        </MemoryRouter>,
      ),
    );
  };
  const back = () => act(() => void expect(runBackHandlers()).toBe(true));

  it('ends on the home page although there is no page before the stage', () => {
    open(null);
    back();
    expect(box.textContent).toBe('/');
    expect(returnToLobby).not.toHaveBeenCalled();
  });

  it('takes the party room back to its lobby', () => {
    open('ABCD');
    back();
    expect(returnToLobby).toHaveBeenCalledWith('ABCD');
    expect(box.textContent).toBe('/party?room=ABCD');
  });
});
