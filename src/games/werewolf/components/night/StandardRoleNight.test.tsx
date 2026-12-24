import { expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { StandardRoleNight } from './StandardRoleNight';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, o?: { round?: number }) => (o?.round === undefined ? key : `night ${o.round}`),
  }),
}));

it('calls the first night "night 1": the round is already counted when the night starts (#1289)', () => {
  const html = renderToStaticMarkup(
    <StandardRoleNight
      role="WEREWOLF"
      players={[]}
      customRoles={[]}
      round={1}
      nightActionLog={[]}
      onAction={() => {}}
      onSkip={() => {}}
    />,
  );
  expect(html).toContain('night 1');
  expect(html).not.toContain('night 2');
});
