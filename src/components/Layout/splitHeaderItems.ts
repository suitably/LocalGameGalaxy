import { orderMenuItems, type MenuItem } from '../../context/headerMenuItems';

const DEFAULT_MAX_PHONE_TOOLBAR_ITEMS = 2;

type HeaderSplit = { toolbar: MenuItem[]; overflow: MenuItem[] };

/**
 * Puts header menu items into the one order (`orderMenuItems`) and splits them. Desktop: all in the toolbar. Otherwise `showAlways` items go
 * in the toolbar (on phones only the first `maxPhoneItems`, default two, in that order),
 * the rest into overflow.
 */
export const splitHeaderItems = (
  items: MenuItem[],
  {
    isDesktop,
    isPhone,
    maxPhoneItems = DEFAULT_MAX_PHONE_TOOLBAR_ITEMS,
  }: { isDesktop: boolean; isPhone: boolean; maxPhoneItems?: number },
): HeaderSplit => {
  const ordered = orderMenuItems(items);
  if (isDesktop) return { toolbar: ordered, overflow: [] };
  let shown = 0;
  const toolbar: MenuItem[] = [];
  const overflow: MenuItem[] = [];
  for (const item of ordered) {
    if (item.showAlways && (!isPhone || shown < maxPhoneItems)) {
      toolbar.push(item);
      shown += 1;
    } else overflow.push(item);
  }
  return { toolbar, overflow };
};
