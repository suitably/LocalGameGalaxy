import type { MenuItem } from '../../context/headerMenuItems';

const MAX_PHONE_TOOLBAR_ITEMS = 2;

type HeaderSplit = { toolbar: MenuItem[]; overflow: MenuItem[] };

/**
 * Splits header menu items. Desktop: all in the toolbar. Otherwise `showAlways` items go
 * in the toolbar (on phones only the first two, in registration order), the rest into overflow.
 */
export const splitHeaderItems = (
  items: MenuItem[],
  { isDesktop, isPhone }: { isDesktop: boolean; isPhone: boolean },
): HeaderSplit => {
  if (isDesktop) return { toolbar: items, overflow: [] };
  let shown = 0;
  const toolbar: MenuItem[] = [];
  const overflow: MenuItem[] = [];
  for (const item of items) {
    if (item.showAlways && (!isPhone || shown < MAX_PHONE_TOOLBAR_ITEMS)) {
      toolbar.push(item);
      shown += 1;
    } else overflow.push(item);
  }
  return { toolbar, overflow };
};
