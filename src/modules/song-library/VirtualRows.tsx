import React, { useCallback, useState } from 'react';
import { List } from '@mui/material';
import { Virtuoso, type Components } from 'react-virtuoso';
import { scrollParent } from '../../lib/utils/scrollParent';

interface VirtualRowsProps<T> {
  items: T[];
  rowKey: (item: T) => string;
  /** The row may change its height, but needs padding instead of an outer margin. */
  renderRow: (item: T) => React.ReactNode;
  /** `list` when every row is a list item. */
  role?: 'list';
}

interface RowsContext {
  role?: 'list';
}

/** Drawn above and below the visible part, so that a quick swipe or the Tab key finds rows. */
const OVERSCAN_PX = 300;

// Defined once so Virtuoso does not remount the rows on every render; the role arrives as context.
const components: Components<unknown, RowsContext> = {
  List: React.forwardRef(({ context, children, ...rest }, ref) => (
    <List component="div" disablePadding role={context.role} {...rest} ref={ref}>
      {children}
    </List>
  )),
  Item: ({ context, item: _item, children, ...rest }) => (
    <div role={context.role && 'presentation'} {...rest}>
      {children}
    </div>
  ),
};

/** Rows of a long list that scroll with the page around them; only the visible ones are drawn (#2595). */
export function VirtualRows<T>({ items, rowKey, renderRow, role }: VirtualRowsProps<T>) {
  /** Undefined until the first layout; null when the page itself scrolls. */
  const [scroller, setScroller] = useState<HTMLElement | null>();
  const findScroller = useCallback((el: HTMLDivElement | null) => {
    if (el) setScroller(scrollParent(el));
  }, []);
  return (
    <div ref={findScroller}>
      {scroller !== undefined && (
        <Virtuoso<T, RowsContext>
          data={items}
          context={{ role }}
          components={components as Components<T, RowsContext>}
          computeItemKey={(_, item) => rowKey(item)}
          itemContent={(_, item) => renderRow(item)}
          increaseViewportBy={OVERSCAN_PX}
          skipAnimationFrameInResizeObserver // a row may correct the scroll position before the paint
          customScrollParent={scroller ?? undefined}
          useWindowScroll={scroller === null}
        />
      )}
    </div>
  );
}
