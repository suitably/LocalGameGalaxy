import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfirmDialogProps } from '../../../../components/common/ConfirmDialog';
import type { WerewolfRoomView } from '../../logic/werewolfRoomView';
import { RoomSkip } from './RoomSkip';

// The tests run without a DOM: state lives in `store` and every render is a fresh one.
const store = vi.hoisted(() => ({
  state: null as unknown,
  buttons: [] as { text: string; click: () => void }[],
  dialog: null as unknown,
}));

vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: () => [store.state, (next: unknown) => (store.state = next)],
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { name: string }) => (opts ? `${key} ${opts.name}` : key),
  }),
}));
vi.mock('@mui/material', async (original) => ({
  ...(await original<typeof import('@mui/material')>()),
  Button: ({ children, onClick }: { children: string; onClick: () => void }) => {
    store.buttons.push({ text: children, click: onClick });
    return children;
  },
}));
vi.mock('../../../../components/common/ConfirmDialog', () => ({
  ConfirmDialog: (props: ConfirmDialogProps) => {
    store.dialog = props;
    return null;
  },
}));

const view = (fields: Partial<WerewolfRoomView>) =>
  ({
    phase: 'DAY',
    waiting: [],
    calling: null,
    hunter: null,
    players: [
      { id: 'a', name: 'Anna', isAlive: true },
      { id: 'b', name: 'Ben', isAlive: true },
    ],
    ...fields,
  }) as WerewolfRoomView;

const onSkip = vi.fn();
const render = (v: WerewolfRoomView) => {
  store.buttons = [];
  store.dialog = null;
  const html = renderToStaticMarkup(<RoomSkip view={v} onSkip={onSkip} />);
  return { html, buttons: store.buttons, dialog: store.dialog as ConfirmDialogProps };
};

describe('RoomSkip', () => {
  beforeEach(() => {
    store.state = null;
    onSkip.mockClear();
  });

  it('renders nothing by day when the room waits for nobody', () => {
    expect(render(view({})).html).toBe('');
  });

  it('skips the chosen player only after the confirmation', () => {
    const day = view({ waiting: ['a', 'b'] });
    const first = render(day);
    expect(first.buttons.map((b) => b.text)).toEqual([
      'games.werewolf.room.skip_player Anna',
      'games.werewolf.room.skip_player Ben',
    ]);
    expect(first.dialog.open).toBe(false);

    first.buttons[1].click();
    const { dialog } = render(day);
    expect(dialog).toMatchObject({
      open: true,
      message: 'games.werewolf.room.skip_player_confirm Ben',
    });
    expect(onSkip).not.toHaveBeenCalled();

    dialog.onConfirm();
    expect(onSkip).toHaveBeenCalledExactlyOnceWith('b');
    expect(render(day).dialog.open).toBe(false);
  });

  it('skips nobody when cancelled', () => {
    const day = view({ waiting: ['a'] });
    render(day).buttons[0].click();
    render(day).dialog.onCancel();
    expect(render(day).dialog.open).toBe(false);
    expect(onSkip).not.toHaveBeenCalled();
  });

  it('names no role or player at night', () => {
    const night = view({ phase: 'NIGHT', calling: 'WITCH' });
    render(night).buttons[0].click();
    const { html, buttons, dialog } = render(night);
    expect(buttons.map((b) => b.text)).toEqual(['games.werewolf.room.skip_call']);
    expect(dialog.message).toBe('games.werewolf.room.skip_call_confirm');
    expect(html).not.toMatch(/Anna|Ben|witch/i);
    dialog.onConfirm();
    expect(onSkip).toHaveBeenCalledExactlyOnceWith(undefined);
  });

  it('offers to skip the shot of the hunter', () => {
    const { buttons } = render(view({ phase: 'HUNTER_SHOT', hunter: 'a' }));
    expect(buttons.map((b) => b.text)).toEqual(['games.werewolf.room.skip_hunter']);
  });
});
