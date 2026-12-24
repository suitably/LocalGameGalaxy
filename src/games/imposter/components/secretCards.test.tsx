// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openSecretCard } from '../../../components/games/testing/openSecretCard';
import { HandoverView } from './HandoverView';
import { RoomCard } from './room/RoomCard';

const passed = (isImposter: boolean) =>
  openSecretCard(
    <HandoverView
      playerName="Ann"
      isImposter={isImposter}
      word="Pizza"
      hint="Burger"
      onConfirmed={() => {}}
    />,
  );
const inRoom = (imposter: boolean) =>
  openSecretCard(
    <RoomCard
      me={{ id: 'a', imposter, clue: imposter ? 'Burger' : 'Pizza', seen: false, vote: null }}
      onSeen={() => {}}
    />,
  );

// #1286: the colour of the open card told the whole table who the imposter is.
describe.each([
  ['on one device', passed],
  ['in a party room', inRoom],
])('Imposter card %s', (_, open) => {
  beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
  afterEach(() => vi.unstubAllGlobals());

  it('looks the same for the imposter and everyone else', () => {
    expect(open(true).look).toBe(open(false).look);
  });

  it('tells each role apart by its text only', () => {
    expect(open(true).text).toContain('you_are_imposter');
    expect(open(true).text).not.toContain('Pizza');
    expect(open(false).text).toContain('Pizza');
    expect(open(false).text).not.toContain('you_are_imposter');
  });

  it('confirms with the normal primary button', () => {
    expect(open(true).look).toContain('MuiButton-containedPrimary');
  });
});
