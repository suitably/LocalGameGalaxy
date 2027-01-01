import React, { useLayoutEffect, useRef, useState } from 'react';
import { List, ListItemButton, ListItemText, ListSubheader } from '@mui/material';
import ExpandLessIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreIcon from '@mui/icons-material/ExpandMoreRounded';
import { scrollParent } from '../../lib/utils/scrollParent';
import type { LibrarySong } from './songLibrary';
import { VirtualRows } from './VirtualRows';

interface LibraryGroupSection<S extends LibrarySong = LibrarySong> {
  key: string;
  /** Sub-heading inside the group (e.g. the album of an artist); none shows no heading. */
  label?: string;
  songs: S[];
}

export interface LibraryGroup<S extends LibrarySong = LibrarySong> {
  key: string;
  title: string;
  subtitle: string;
  sections: LibraryGroupSection<S>[];
}

interface LibraryGroupListProps<S extends LibrarySong> {
  groups: LibraryGroup<S>[];
  /** One song row; each game draws its own (cover and queue in Melodiq, scores in Notes). */
  renderSong: (song: S) => React.ReactNode;
}

interface GroupRowProps<S extends LibrarySong> {
  group: LibraryGroup<S>;
  open: boolean;
  onToggle: () => void;
  renderSong: (song: S) => React.ReactNode;
}

/** The group's own row and, while it is open, its songs. */
function GroupRow<S extends LibrarySong>({ group, open, onToggle, renderSong }: GroupRowProps<S>) {
  const row = useRef<HTMLDivElement>(null);
  const tappedAt = useRef<number | null>(null);

  // The group that closes may be above this one: the tapped row stays under the finger. Virtuoso
  // takes a height that changes after a scroll upwards for one to make up for, so this waits until
  // it has measured the rows (its observer is older, so it is called first), still before the paint.
  useLayoutEffect(() => {
    const el = row.current;
    const top = tappedAt.current;
    tappedAt.current = null;
    if (!el || top === null) return undefined;
    const observer = new ResizeObserver(() => {
      observer.disconnect();
      const moved = el.getBoundingClientRect().top - top;
      if (moved) (scrollParent(el) ?? window).scrollBy(0, moved);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [open]);

  const toggle = () => {
    tappedAt.current = row.current?.getBoundingClientRect().top ?? null;
    onToggle();
  };
  return (
    <>
      <ListItemButton ref={row} divider aria-expanded={open} onClick={toggle}>
        <ListItemText
          primary={group.title}
          secondary={group.subtitle}
          primaryTypographyProps={{ noWrap: true, fontWeight: 600 }}
        />
        {open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
      </ListItemButton>
      {open && (
        <List disablePadding sx={{ bgcolor: 'action.hover' }}>
          {group.sections.map((section) => (
            <React.Fragment key={section.key}>
              {section.label !== undefined && (
                <ListSubheader sx={{ bgcolor: 'transparent', lineHeight: 2.5 }}>
                  {section.label}
                </ListSubheader>
              )}
              {section.songs.map((song) => (
                <React.Fragment key={song.id}>{renderSong(song)}</React.Fragment>
              ))}
            </React.Fragment>
          ))}
        </List>
      )}
    </>
  );
}

/** Artists or albums as an accordion list: one group open at a time, its songs below it. */
export function LibraryGroupList<S extends LibrarySong>({
  groups,
  renderSong,
}: LibraryGroupListProps<S>) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  return (
    <VirtualRows
      items={groups}
      rowKey={(group) => group.key}
      renderRow={(group) => (
        <GroupRow
          group={group}
          open={openKey === group.key}
          onToggle={() => setOpenKey((key) => (key === group.key ? null : group.key))}
          renderSong={renderSong}
        />
      )}
    />
  );
}
