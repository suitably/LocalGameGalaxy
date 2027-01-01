import { companionErrorText } from '../../../../lib/companion/companionErrorText';
import { Button, Link, Stack } from '@mui/material';
import BatchIcon from '@mui/icons-material/LibraryAddRounded';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import type { LibraryTab } from '../../../../modules/song-library';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../../components/common/ConfirmDialog';
import { EmptyState } from '../../../../components/common/EmptyState';
import { ListSkeleton } from '../../../../components/common/ListSkeleton';
import {
  scoreSearchUrl,
  songsterrSearchUrl,
  type CompanionSong,
} from '../../../../lib/companion/songScoresApi';
import { deleteLibrarySong } from '../../../../lib/companion/notesLibraryApi';
import { useServerRights } from '../../../../lib/companion/useServerRights';
import {
  activeFilterCount,
  catalogFacets,
  searchCatalog,
  type CatalogMatch,
} from '../logic/catalogSearch';
import type { CatalogEntry, CatalogItem, CatalogScore } from '../logic/scoreCatalog';
import type { CatalogSearchState } from '../useCatalogSearch';
import type { ScoreCatalog } from '../useScoreCatalog';
import { ErrorAlert } from '../../components/ErrorAlert';
import { BatchImportDialog } from './BatchImportDialog';
import { CatalogEntryCard } from './CatalogEntryCard';
import { CatalogLibraryTabs, CatalogLibraryView } from './CatalogLibraryView';
import { useNotesLibrary } from '../useNotesLibrary';
import { CatalogSearchBar } from './CatalogSearchBar';
import { LibraryRescanButton } from './LibraryRescanButton';
import { ServerNeeded } from './ServerNeeded';
import { SongFilesDialog } from './SongFilesDialog';

interface ScoreLibraryListProps {
  server: ScoreCatalog;
  search: CatalogSearchState;
  onPlay: (item: CatalogScore) => void;
  /** Plays a Melodiq song's karaoke `.txt` as a vocal part (#566). */
  onPlayKaraoke: (song: CompanionSong) => void;
}

/** The Server tab: the library once the server answered, else what to do about it (#1379). */
export function ScoreLibraryList({ server, ...list }: ScoreLibraryListProps) {
  const { state, reload, retry } = server;
  if (state.status === 'loading') return <ListSkeleton rows={3} />;
  if (state.status !== 'ready') return <ServerNeeded onRetry={retry} />;
  return <ScoreLibrary {...list} catalog={state.entries} reload={reload} />;
}

interface ScoreLibraryProps extends Omit<ScoreLibraryListProps, 'server'> {
  catalog: CatalogEntry[];
  reload: () => void;
}

/**
 * The sheet-music library of Melodiq Notes on the server: one entry per song folder, the only
 * store (#568), searchable by text, format, instrument, language and genre.
 */
function ScoreLibrary({ catalog, reload, search, onPlay, onPlayKaraoke }: ScoreLibraryProps) {
  const { t } = useTranslation();
  const k = (key: string, opts?: Record<string, unknown>) =>
    t(`games.melodiq_notes.stage.${key}`, opts ?? {});
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<CatalogEntry | null>(null);
  const [managing, setManaging] = useState<CompanionSong | null>(null);
  const [importing, setImporting] = useState(false);
  const [tab, setTab] = useState<LibraryTab>('all');
  const library = useNotesLibrary(true);
  const rights = useServerRights();

  const facets = useMemo(() => catalogFacets(catalog), [catalog]);
  // translated instrument and format names are searchable too ("Gitarre", "midi")
  const terms = useCallback(
    (item: CatalogItem) =>
      [
        ...item.instruments.map((i) => t(`games.melodiq_notes.stage.instruments.${i}`)),
        t(`games.melodiq_notes.stage.formats.${item.format}`),
      ].join(' '),
    [t],
  );
  // the list follows the search field, so that typing never waits for it (#2595)
  const filters = useDeferredValue(search.filters);
  const matches: CatalogMatch[] = useMemo(
    () => searchCatalog(catalog, filters, terms),
    [catalog, filters, terms],
  );

  const remove = async (entry: CatalogEntry) => {
    setDeleting(null);
    if (entry.karaoke) return;
    try {
      await deleteLibrarySong(entry.song.id);
      reload();
    } catch (e) {
      setError(companionErrorText(t, e));
    }
  };

  const card = (match: CatalogMatch) => (
    <CatalogEntryCard
      key={match.entry.key}
      match={match}
      favorite={library.isFavorite(match.entry.key)}
      onToggleFavorite={() => library.toggleFavorite(match.entry.key)}
      onPlay={onPlay}
      onPlayKaraoke={onPlayKaraoke}
      onDelete={() => setDeleting(match.entry)}
      onManage={() => setManaging(match.entry.song)}
    />
  );

  const noMatch = (
    <EmptyState
      dense
      message={k('no_results')}
      actionLabel={activeFilterCount(search.filters) > 0 ? k('filters_reset') : undefined}
      onAction={search.reset}
    />
  );
  const hidden = matches.length - search.limit;
  return (
    <Stack spacing={1.5}>
      <ErrorAlert error={error} onClose={() => setError(null)} />
      <CatalogSearchBar search={search} facets={facets} resultCount={matches.length} />
      {catalog.length === 0 && <EmptyState dense message={k('notes_empty')} />}
      <CatalogLibraryTabs value={tab} onChange={setTab} />
      {tab === 'all' && catalog.length > 0 && matches.length === 0 && noMatch}
      {tab === 'all' && matches.slice(0, search.limit).map(card)}
      {tab !== 'all' && catalog.length > 0 && (
        <CatalogLibraryView
          tab={tab}
          matches={matches}
          catalog={catalog}
          noMatch={noMatch}
          library={library}
          renderCard={card}
        />
      )}
      {tab === 'all' && hidden > 0 && (
        <Button onClick={search.showMore}>{k('show_more', { count: hidden })}</Button>
      )}
      <Button
        variant="outlined"
        startIcon={<BatchIcon />}
        onClick={() => setImporting(true)}
        sx={{ alignSelf: 'flex-start' }}
      >
        {k('batch_open')}
      </Button>
      <LibraryRescanButton onDone={reload} />
      <Link
        href={scoreSearchUrl('', search.filters.query)}
        target="_blank"
        rel="noopener noreferrer"
        variant="body2"
        title={k('find_scores_hint')}
      >
        {k('find_scores')}
      </Link>
      <Link
        href={songsterrSearchUrl('', search.filters.query)}
        target="_blank"
        rel="noopener noreferrer"
        variant="body2"
        title={k('find_tabs_hint')}
      >
        {k('find_tabs')}
      </Link>
      {managing && (
        <SongFilesDialog
          song={managing}
          rights={rights}
          onClose={(changed) => {
            setManaging(null);
            if (changed) reload();
          }}
        />
      )}
      {importing && (
        <BatchImportDialog
          onClose={(changed) => {
            setImporting(false);
            if (changed) reload();
          }}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        title={k('notes_delete')}
        message={k('notes_delete_confirm', { title: deleting?.title ?? '' })}
        confirmText={t('common.delete')}
        confirmColor="error"
        onConfirm={() => deleting && void remove(deleting)}
        onCancel={() => setDeleting(null)}
      />
    </Stack>
  );
}
