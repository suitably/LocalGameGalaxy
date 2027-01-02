/**
 * TuneTrace: guess songs from a playlist or from scanned song cards [ID: GAME-TUNETRACE]
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Dialog } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { GameHelp } from '../../components/common/GameHelp';
import { LoadingState } from '../../components/common/LoadingState';
import { GameLayout } from '../../components/Layout/GameLayout';
import { SetupLayout } from '../../components/Layout/SetupLayout';
import { useScreenFocus } from '../../components/Layout/useScreenFocus';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { usePageTitle } from '../../context/titleContextCore';
import { useWakeLock } from '../../hooks/useWakeLock';
import { hasYouTubeConsent, setYouTubeConsent } from '../../modules/youtube';
import { AddCardDialog } from './components/AddCardDialog';
import { CardScanner } from './components/CardScanner';
import { DeckEditorView } from './components/DeckEditorView';
import { LoadDecksDialog } from './components/LoadDecksDialog';
import { NewDeckDialog } from './components/NewDeckDialog';
import { RoundView } from './components/RoundView';
import { SavedTimelineCard } from './components/SavedTimelineCard';
import { SetupView } from './components/SetupView';
import { TimelineScreen } from './components/TimelineScreen';
import { useDeckImport } from './hooks/useDeckImport';
import { useTuneTrace } from './hooks/useTuneTrace';
import type { SavedTimeline } from './logic/savedTimeline';
import type { Deck, SongCard } from './logic/types';

/** The game with timelines: its playlists, and the saved game when that one goes on. */
interface TimelineStart {
  type: 'timeline';
  decks: readonly Deck[];
  saved?: SavedTimeline;
}
type Start = { type: 'playlist'; deck: Deck } | TimelineStart | { type: 'scan' };

export const TuneTraceGame: React.FC = () => {
  const { t } = useTranslation();
  usePageTitle(t('games.tunetrace.title'));
  const { decks, isReady, isLoaded, round, leave, ...play } = useTuneTrace();
  const [scanning, setScanning] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  /** The deck in the editor, as it was when it was opened. */
  const [opened, setOpened] = useState<{ deck: Deck; firstCard?: SongCard } | null>(null);
  const [creating, setCreating] = useState(false);
  /** A scanned card whose deck is not on this device yet. */
  const [missing, setMissing] = useState<{ code: string; card: SongCard } | null>(null);
  /** A scanned card that neither this device nor, as far as it was asked, the collection has. */
  const [unknown, setUnknown] = useState<SongCard | null>(null);
  const { busy, importDeck } = useDeckImport();
  /** What the player wanted to start when the YouTube question came up. */
  const [asking, setAsking] = useState<Start | null>(null);
  /** The game with timelines; its screen brings its own header items. */
  const [timeline, setTimeline] = useState<TimelineStart | null>(null);
  const closeTimeline = useCallback(() => setTimeline(null), []);
  const isTimeline = timeline !== null;
  const isPlaying = round !== null;
  useWakeLock(isPlaying);
  const isEditing = opened !== null;
  const screen = isTimeline ? 'timeline' : isEditing ? 'editor' : 'setup';
  useScreenFocus(isPlaying ? `song-${round.song.youtubeId}` : screen);

  const { setHomeAction } = useHeaderLayout();
  useEffect(() => {
    if (isTimeline) return;
    setHomeAction(isPlaying ? leave : isEditing ? () => setOpened(null) : null);
    return () => setHomeAction(null);
  }, [isPlaying, isEditing, isTimeline, leave, setHomeAction]);

  const begin = (start: Start) => {
    if (start.type === 'scan') setScanning(true);
    else if (start.type === 'timeline') setTimeline(start);
    else play.playPlaylist(start.deck);
  };
  // Every song comes from YouTube, so a "no" given earlier (Melodiq backgrounds) is asked again.
  const start = (wanted: Start) => (hasYouTubeConsent() ? begin(wanted) : setAsking(wanted));

  const loadAndPlay = async ({ code, card }: { code: string; card: SongCard }) => {
    const loaded = await importDeck(card.deck);
    if (!loaded) setUnknown(card);
    else if (loaded.length && play.playCard(code, loaded).type !== 'song') setUnknown(card);
  };

  // A deck of own cards is gone with its last one; the editor stays open for the next.
  const editing =
    opened && (decks.find(({ id }) => id === opened.deck.id) ?? { ...opened.deck, cards: {} });

  if (timeline)
    return (
      <TimelineScreen
        firstDecks={timeline.decks}
        saved={timeline.saved}
        decks={decks}
        onExit={closeTimeline}
      />
    );

  return (
    <>
      <GameHelp i18nKey="games.tunetrace.info" />
      {editing && (
        <GameLayout maxWidth="md">
          <DeckEditorView deck={editing} decks={decks} firstCard={opened?.firstCard} />
        </GameLayout>
      )}
      {!editing && round && (
        <GameLayout maxWidth="sm">
          <RoundView
            round={round}
            decks={decks}
            isSilent={unknown !== null}
            onReveal={play.showSolution}
            onCorrect={play.correct}
            onNext={round.source === 'card' ? () => setScanning(true) : play.nextSong}
          />
        </GameLayout>
      )}
      {!editing && !round && (
        <SetupLayout>
          <SavedTimelineCard
            decks={decks}
            isLoaded={isLoaded}
            onContinue={(own, saved) => start({ type: 'timeline', decks: own, saved })}
            onNewGame={(own) => start({ type: 'timeline', decks: own })}
          />
          <SetupView
            decks={decks}
            isReady={isReady}
            onPlay={(deck) => start({ type: 'playlist', deck })}
            onPlayTimeline={(deck) => start({ type: 'timeline', decks: [deck] })}
            onEdit={(deck) => setOpened({ deck })}
            onLoadMore={() => setLoadingMore(true)}
            onCreate={() => setCreating(true)}
            onScan={() => start({ type: 'scan' })}
          />
        </SetupLayout>
      )}
      {scanning && (
        <CardScanner
          onScan={play.playCard}
          onClose={() => setScanning(false)}
          onUnknownDeck={(code, card) => {
            setScanning(false);
            setMissing({ code, card });
          }}
          onUnknownSong={(card) => {
            setScanning(false);
            setUnknown(card);
          }}
        />
      )}
      {loadingMore && <LoadDecksDialog decks={decks} onClose={() => setLoadingMore(false)} />}
      {creating && (
        <NewDeckDialog
          decks={decks}
          onCreated={(deck, firstCard) => {
            setCreating(false);
            setOpened({ deck, firstCard });
          }}
          onClose={() => setCreating(false)}
        />
      )}
      <Dialog
        open={busy}
        slotProps={{ paper: { 'aria-label': t('games.tunetrace.scan.loading') } }}
      >
        <LoadingState label={t('games.tunetrace.scan.loading')} />
      </Dialog>
      {unknown && (
        <AddCardDialog
          card={unknown}
          deck={decks.find(({ id }) => id === unknown.deck)}
          onSave={async (card) => {
            await play.addCard(card);
            setUnknown(null);
          }}
          onClose={() => setUnknown(null)}
        />
      )}
      <ConfirmDialog
        open={missing !== null}
        title={t('games.tunetrace.scan.missing_title')}
        message={t('games.tunetrace.scan.missing_body')}
        confirmText={t('games.tunetrace.scan.missing_load')}
        onCancel={() => setMissing(null)}
        onConfirm={() => {
          setMissing(null);
          if (missing) void loadAndPlay(missing);
        }}
      />
      <ConfirmDialog
        open={asking !== null}
        title={t('games.tunetrace.youtube.title')}
        message={t('games.tunetrace.youtube.body')}
        confirmText={t('games.tunetrace.youtube.allow')}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          setYouTubeConsent('granted');
          setAsking(null);
          if (asking) begin(asking);
        }}
      />
    </>
  );
};
