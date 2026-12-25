import { describe, expect, it } from 'vitest';
import { loadPushWorker } from './serviceWorker.testUtils';

describe('default text of a push notification (public/sw-push.js, #1462)', () => {
  it.each([
    ['de', 'Du bist dran!'],
    ['de-AT', 'Du bist dran!'],
    ['en-GB', "It's your turn!"],
    ['fr', "It's your turn!"],
  ])('names the app and asks in the browser language (%s)', (language, body) => {
    const { push } = loadPushWorker({ language });
    for (const text of [undefined, '{}', '{"title":"","body":null}'])
      expect(push(text)).toMatchObject({ title: 'Nexumia', options: { body } });
  });

  it('shows a text that is no JSON below the app name', () => {
    const shown = loadPushWorker().push('Ben drew something');
    expect(shown).toMatchObject({ title: 'Nexumia', options: { body: 'Ben drew something' } });
  });

  it('shows what the game sent', () => {
    const shown = loadPushWorker({ language: 'de' }).push('{"title":"Story","body":"Your turn"}');
    expect(shown).toMatchObject({ title: 'Story', options: { body: 'Your turn' } });
  });
});
