import { Box, Tab, Tabs } from '@mui/material';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../../../components/common/EmptyState';
import {
  LIBRARY_TABS,
  LibraryGroupList,
  VirtualRows,
  songsByIds,
  toAlbumGroups,
  toArtistGroups,
  type LibraryGroup,
  type LibraryGroupLabels,
  type LibraryTab,
} from '../../../../modules/song-library';
import type { CatalogMatch } from '../logic/catalogSearch';
import type { CatalogEntry } from '../logic/scoreCatalog';
import type { NotesLibrary } from '../useNotesLibrary';

interface LibrarySongMatch {
  id: string;
  title: string;
  artist: string;
  album?: string;
  match: CatalogMatch;
}

const k = (key: string) => `games.melodiq_notes.stage.library.${key}`;

/** All / Artists / Albums / Favourites / Playlists over the search results (#636, shared with Melodiq). */
export function CatalogLibraryTabs(props: {
  value: LibraryTab;
  onChange: (t: LibraryTab) => void;
}) {
  const { t } = useTranslation();
  return (
    <Tabs
      value={props.value}
      onChange={(_, tab: LibraryTab) => props.onChange(tab)}
      variant="scrollable"
      scrollButtons={false}
      aria-label={t(k('tabs_label'))}
      sx={{ borderBottom: 1, borderColor: 'divider' }}
    >
      {LIBRARY_TABS.map((tab) => (
        <Tab key={tab} value={tab} label={t(k(`tab_${tab}`))} sx={{ minWidth: 0, px: 1.5 }} />
      ))}
    </Tabs>
  );
}

interface CatalogLibraryViewProps {
  tab: Exclude<LibraryTab, 'all'>;
  matches: CatalogMatch[];
  /** All songs, to tell a favourite or playlist that does not match from none at all. */
  catalog: CatalogEntry[];
  /** Shown when the library has songs for the tab, but none matches. */
  noMatch: ReactNode;
  library: NotesLibrary;
  renderCard: (match: CatalogMatch) => ReactNode;
}

/** The search results grouped by artist, album or playlist, or only the favourites. */
export function CatalogLibraryView({
  tab,
  matches,
  catalog,
  noMatch,
  library,
  renderCard,
}: CatalogLibraryViewProps) {
  const { t } = useTranslation();
  const songs = useMemo<LibrarySongMatch[]>(
    () =>
      matches.map((match) => ({
        id: match.entry.key,
        title: match.entry.title,
        artist: match.entry.artist,
        album: match.entry.song.album,
        match,
      })),
    [matches],
  );
  const groups = useMemo((): LibraryGroup<LibrarySongMatch>[] => {
    const count = (n: number) => t(k('songs'), { count: n });
    if (tab === 'playlists') {
      return library.playlists
        .map((p) => ({
          key: p.id,
          title: p.name,
          subtitle: count(p.songs.length),
          sections: [{ key: p.id, songs: songsByIds(songs, p.songs) }],
        }))
        .filter((g) => g.sections[0].songs.length > 0);
    }
    if (tab !== 'artists' && tab !== 'albums') return [];
    const labels: LibraryGroupLabels = {
      unknownArtist: t(k('unknown_artist')),
      unknownAlbum: t(k('unknown_album')),
      artistSummary: (albums, n) => `${t(k('albums'), { count: albums })} · ${count(n)}`,
      albumSummary: (artist, n) => `${artist} · ${count(n)}`,
    };
    return tab === 'artists' ? toArtistGroups(songs, labels) : toAlbumGroups(songs, labels);
  }, [tab, songs, library.playlists, t]);

  const inCatalog = (ids: readonly string[]) => catalog.some((entry) => ids.includes(entry.key));

  if (tab === 'favorites') {
    const favorites = songsByIds(songs, library.favorites);
    if (favorites.length === 0) {
      if (inCatalog(library.favorites)) return noMatch;
      return <EmptyState dense message={t(k('no_favorites'))} />;
    }
    return (
      <VirtualRows
        items={favorites}
        rowKey={(s) => s.id}
        renderRow={(s) => <Box sx={{ pb: 1.5 }}>{renderCard(s.match)}</Box>}
      />
    );
  }
  if (groups.length === 0) {
    if (tab !== 'playlists' || library.playlists.some((p) => inCatalog(p.songs))) return noMatch;
    return <EmptyState dense message={t(k('no_playlists'))} />;
  }
  return (
    <LibraryGroupList
      groups={groups}
      renderSong={(s) => <Box sx={{ px: 1, py: 0.75 }}>{renderCard(s.match)}</Box>}
    />
  );
}
