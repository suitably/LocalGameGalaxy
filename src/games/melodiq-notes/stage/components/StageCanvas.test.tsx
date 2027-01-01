// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubCanvas } from '../../../../lib/testing/stubCanvas';
import type { StageClock } from '../../pult/logic/protocol';
import { packChart, songKeyOf } from '../../pult/logic/pultSong';
import { PultEngine } from '../../pult/PultEngine';
import { fakeSound, run, song } from '../engine/__tests__/fixtures';
import { seatRemotes, showRemoteInput } from '../engine/remote';
import { StageEngine } from '../engine/StageEngine';
import { getJudgementPalette, setJudgementPalette } from '../logic/judgementStyle';
import { getVocalLaneMode, setVocalLaneMode } from '../logic/vocalLaneMode';
import type { StageDisplay } from '../render/stageRenderer';
import type { StageTexts } from '../render/common';
import { StageCanvas } from './StageCanvas';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const word = () => 'x';
const texts: StageTexts = {
  player: word,
  keyboardFocus: 'x',
  instrument: word,
  drum: word,
  drumKey: word,
  nextGrip: 'x',
  fromFret: word,
  judgement: { perfect: 'x', good: 'x', miss: 'x', learn: 'x', wrong: 'x' },
  combo: 'x',
  noPlayers: 'x',
  score: word,
};
const noop = () => {};

let root: Root;
let canvas: ReturnType<typeof stubCanvas>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  canvas = stubCanvas();
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const show = (engine: StageEngine, display: StageDisplay = 'instrument') =>
  act(() =>
    root.render(
      <StageCanvas
        engine={engine}
        display={display}
        texts={texts}
        onGesture={noop}
        onTogglePause={noop}
      />,
    ),
  );

function stage() {
  const engine = new StageEngine(fakeSound());
  engine.loadSong(song());
  engine.setMode('perform');
  show(engine);
  return engine;
}

/** The picture is drawn (again), then nothing is drawn and no frame asked for. */
function expectOnePicture() {
  expect(canvas.frames(1)).not.toEqual([]);
  expectStill();
}
function expectStill() {
  expect(canvas.frames(60)).toEqual([]);
  expect(canvas.waiting()).toBe(false);
}

describe('StageCanvas', () => {
  it('draws the stage once before the start and then rests', () => {
    stage();
    expectOnePicture();
  });

  it('draws every frame from the count-in on, and rests again in a pause', () => {
    const engine = stage();
    canvas.frames(2);
    engine.start();
    for (let i = 0; i < 5; i++) expect(canvas.frames(1)).not.toEqual([]);
    engine.pause();
    expectOnePicture();
    engine.seekTo(2);
    expectOnePicture();
  });

  it('shows a key played before the start, and that it is let go', () => {
    const engine = stage();
    canvas.frames(2);
    engine.hit(60);
    expectOnePicture();
    vi.advanceTimersByTime(1000);
    expectOnePicture();
  });

  it('follows the sung pitch before the start, but not a silent microphone', () => {
    const engine = stage();
    canvas.frames(2);
    engine.setVoice(64, true);
    expectOnePicture();
    engine.setVoice(64, false);
    expectOnePicture();
    engine.setVoice(64, false);
    expectStill();
  });

  it('lets the effects of the last hit end after a pause', () => {
    const engine = stage();
    engine.start();
    run(engine, 2.02);
    engine.hit(60);
    engine.pause();
    expect(engine.players[0].fx).toHaveLength(1);
    expect(canvas.frames(10)).not.toEqual([]);
    expect(canvas.frames(1)).not.toEqual([]);
    canvas.frames(100);
    vi.advanceTimersByTime(1000);
    canvas.frames(1);
    expectStill();
  });

  it('shows another view and a new size before the start', () => {
    let resized = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(onResize: () => void) {
          resized = onResize;
        }
        observe() {}
        disconnect() {}
      },
    );
    const engine = stage();
    canvas.frames(2);
    show(engine, 'notation');
    expectOnePicture();
    resized();
    expectOnePicture();
  });

  it('shows a setting changed in the sheet over the stage', () => {
    const before = { lane: getVocalLaneMode(), palette: getJudgementPalette() };
    stage();
    canvas.frames(2);
    setVocalLaneMode('pitch');
    expectOnePicture();
    setJudgementPalette('colorblind');
    expectOnePicture();
    setVocalLaneMode(before.lane);
    setJudgementPalette(before.palette);
  });

  it('shows what a pult plays before the start', () => {
    const engine = stage();
    seatRemotes(engine, [{ id: 'a', name: 'Ann', partId: 'piano', inst: 'keyboard' }]);
    canvas.frames(2);
    showRemoteInput(engine, 'a', { kind: 'lane', lane: 62 });
    expectOnePicture();
    showRemoteInput(engine, 'a', { kind: 'voice', pitch: 62 });
    expectOnePicture();
  });

  it('follows a jump of the paused stage on a pult', () => {
    const pult = new PultEngine(fakeSound(), () => 0);
    pult.setOffset(0);
    const clock: StageClock = {
      songKey: songKeyOf(song()),
      at: 0,
      beat: 1,
      startBeat: 0,
      rate: 0,
      play: 'paused',
      mode: 'perform',
      loop: null,
      pass: 1,
    };
    pult.loadChart(packChart(song(), 'piano')!);
    pult.applyClock(clock);
    pult.tick(0.02);
    show(pult);
    expectOnePicture();
    pult.tick(0.02);
    expectStill();
    pult.applyClock({ ...clock, beat: 3, pass: 2 });
    pult.tick(0.02);
    expectOnePicture();
    pult.applyClock({ ...clock, beat: 2.9, pass: 2 });
    pult.tick(0.02);
    expectOnePicture();
  });
});
