import React, { useState } from 'react';
import { Collapse, List, ListItemButton, ListItemText, ListSubheader } from '@mui/material';
import ExpandLessIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreIcon from '@mui/icons-material/ExpandMoreRounded';
import type { LibrarySong } from './songLibrary';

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

/** Artists or albums as an accordion list: one group open at a time, its songs below it. */
export function LibraryGroupList<S extends LibrarySong>({
  groups,
  renderSong,
}: LibraryGroupListProps<S>) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  return (
    <List disablePadding>
      {groups.map((group) => {
        const open = openKey === group.key;
        return (
          <React.Fragment key={group.key}>
            <ListItemButton
              divider
              aria-expanded={open}
              onClick={() => setOpenKey(open ? null : group.key)}
            >
              <ListItemText
                primary={group.title}
                secondary={group.subtitle}
                primaryTypographyProps={{ noWrap: true, fontWeight: 600 }}
              />
              {open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
            </ListItemButton>
            <Collapse in={open} unmountOnExit>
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
            </Collapse>
          </React.Fragment>
        );
      })}
    </List>
  );
}
