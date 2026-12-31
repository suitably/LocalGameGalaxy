// @vitest-environment happy-dom
/** #2490: a zone is not put over the zone of another player. */
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  button,
  drag,
  drawLayer,
  handle,
  page,
  press,
  seat,
  sent,
  show,
  start,
  told,
  zone,
} from './zoneTestTable';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
describe('the zone of another player (#2490)', () => {
  const theirs = { ...zone('theirs', 0), x: 500 };
  const blocked = () => page.querySelector('[data-testid="zone-blocked"]');
  const seats = [seat(0), seat(1)];

  it('the own zone turns red over it, stays where it was when dropped, and a toast says why', async () => {
    await show(start([zone('mine', 1), theirs], seats), { viewerSeat: 1 });
    const grip = button('games.tabletop.moveZone')!;
    await press(grip, 'pointerdown', 200, 90);
    await press(document.body, 'pointermove', 250, 90);
    expect(blocked()).toBeNull();
    await press(document.body, 'pointermove', 500, 90);
    expect(blocked()).not.toBeNull();
    await press(document.body, 'pointerup', 500, 90);
    await drag(handle('se')!, [300, 300], [550, 300]);
    expect(sent).toEqual([]);
    expect(blocked()).toBeNull();
    expect(told).toEqual(Array(2).fill('games.tabletop.zonePlaceTaken'));
    await drag(grip, [200, 90], [250, 90]);
    expect(sent).toHaveLength(1);
  });

  it('no zone is drawn there; drawing goes on', async () => {
    await show(start([theirs], seats), { viewerSeat: 1 });
    await act(async () => button('games.tabletop.addHiddenZone')!.click());
    await drag(drawLayer()!, [450, 50], [650, 250]);
    expect(sent).toEqual([]);
    expect(told).toEqual(['games.tabletop.zonePlaceTaken']);
    await drag(drawLayer()!, [50, 50], [250, 250]);
    expect(sent).toHaveLength(1);
  });

  it('edit mode lays zones out freely', async () => {
    await show(start([zone('mine', 1), theirs], [seat(1), seat(0)]), {
      canDeleteSelection: true,
      editMode: true,
    });
    await drag(button('games.tabletop.moveZone')!, [200, 90], [500, 90]);
    expect(sent).toHaveLength(1);
    expect(told).toEqual([]);
  });
});
