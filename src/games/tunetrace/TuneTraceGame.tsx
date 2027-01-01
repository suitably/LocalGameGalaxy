/**
 * TuneTrace: guess songs from a playlist or from scanned song cards [ID: GAME-TUNETRACE]
 */
import React, { useEffect, useState } from 'react';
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
import { SetupView } from './components/SetupView';
import { useDeckImport } from './hooks/useDeckImport';
import { useTuneTrace } from './hooks/useTuneTrace';
import type { Deck, SongCard } from './logic/types';

type Start = { type: 'playlist'; deck: Deck } | { type: 'scan' };

export const TuneTraceGame: React.FC = () => {
  const { t } = useTranslation();
  usePageTitle(t('games.tunetrace.title'));
  const { decks, isReady, round, leave, ...play } = useTuneTrace();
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
  const isPlaying = round !== null;
  useWakeLock(isPlaying);
  const isEditing = opened !== null;
  useScreenFocus(isPlaying ? `song-${round.song.youtubeId}` : isEditing ? 'editor' : 'setup');

  const { setHomeAction } = useHeaderLayout();
  useEffect(() => {
    setHomeAction(isPlaying ? leave : isEditing ? () => setOpened(null) : null);
    return () => setHomeAction(null);
  }, [isPlaying, isEditing, leave, setHomeAction]);

  const begin = (start: Start) => {
    if (start.type === 'scan') setScanning(true);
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
          <SetupView
            decks={decks}
            isReady={isReady}
            onPlay={(deck) => start({ type: 'playlist', deck })}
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
