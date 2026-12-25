import { expect, it } from 'vitest';
import { updateStep, type UpdateMoment } from './updatePolicy';

const HUB: UpdateMoment = {
  onHub: true,
  onScreen: false,
  sessionBehind: false,
  modalOpen: false,
};

it.each<[string, Partial<UpdateMoment>, string]>([
  ['the idle hub', {}, 'load'],
  ['the hub with an open dialog', { modalOpen: true }, 'wait'],
  ['the hub with a session behind it', { sessionBehind: true }, 'tell'],
  ['a game', { onHub: false }, 'tell'],
  ['a dialog in a game', { onHub: false, modalOpen: true }, 'tell'],
  ['a TV view', { onHub: false, onScreen: true }, 'wait'],
])('%s', (_name, moment, step) => {
  expect(updateStep({ ...HUB, ...moment })).toBe(step);
});
