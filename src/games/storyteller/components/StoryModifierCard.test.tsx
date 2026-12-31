/** A screen reader says what the time limit dropdown is for (#2432). */
// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { realTexts } from '../../../lib/testing/deleteQuestion';
import { dropdownNames } from '../../../lib/testing/dropdownNames';
import { mountForTests } from '../../../lib/testing/mountForTests';
import type { StoryModifierSettings } from '../types';
import { StoryModifierCard } from './StoryModifierCard';

const show = mountForTests();
const modifiers = {
  blindMode: { enabled: false },
  timeAttack: { enabled: true, timeLimitSeconds: 60 },
  wordRoulette: { enabled: false },
} as StoryModifierSettings;

it('names the time limit after its option', async () => {
  await realTexts('en');
  await show(<StoryModifierCard modifiers={modifiers} onUpdateModifier={() => {}} />);
  expect(dropdownNames()).toEqual(['Time attack']);
});
