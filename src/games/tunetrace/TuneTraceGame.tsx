/**
 * TuneTrace: guess songs from a playlist or from scanned song cards [ID: GAME-TUNETRACE]
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { GameHelp } from '../../components/common/GameHelp';
import { GameLayout } from '../../components/Layout/GameLayout';
import { SetupLayout } from '../../components/Layout/SetupLayout';
import { useScreenFocus } from '../../components/Layout/useScreenFocus';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { usePageTitle } from '../../context/titleContextCore';
import { useNotify } from '../../hooks/notifyContextCore';
import { useWakeLock } from '../../hooks/useWakeLock';
import { hasYouTubeConsent, setYouTubeConsent } from '../../modules/youtube';
import { CardScanner } from './components/CardScanner';
import { LoadDecksDialog } from './components/LoadDecksDialog';
import { RoundView } from './components/RoundView';
import { SetupView } from './components/SetupView';
import { useDeckImport } from './hooks/useDeckImport';
import { useTuneTrace } from './hooks/useTuneTrace';
import type { Deck } from './logic/types';

type Start = { type: 'playlist'; deck: Deck } | { type: 'scan' };

export const TuneTraceGame: React.FC = () => {
  const { t } = useTranslation();
  usePageTitle(t('games.tunetrace.title'));
  const { decks, isReady, round, playPlaylist, nextSong, playCard, showSolution, correct, leave } =
    useTuneTrace();
  const [scanning, setScanning] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  /** A scanned card whose deck is not on this device yet. */
  const [missing, setMissing] = useState<{ code: string; deck: string } | null>(null);
  const { importDeck } = useDeckImport();
  /** What the player wanted to start when the YouTube question came up. */
  const [asking, setAsking] = useState<Start | null>(null);
  const notify = useNotify();
  const isPlaying = round !== null;
  useWakeLock(isPlaying);
  useScreenFocus(isPlaying ? `song-${round.song.youtubeId}` : 'setup');

  const { setHomeAction } = useHeaderLayout();
  useEffect(() => {
    setHomeAction(isPlaying ? leave : null);
    return () => setHomeAction(null);
  }, [isPlaying, leave, setHomeAction]);

  const begin = (start: Start) => {
    if (start.type === 'scan') setScanning(true);
    else playPlaylist(start.deck);
  };
  // Every song comes from YouTube, so a "no" given earlier (Melodiq backgrounds) is asked again.
  const start = (wanted: Start) => (hasYouTubeConsent() ? begin(wanted) : setAsking(wanted));

  const loadAndPlay = async ({ code, deck }: { code: string; deck: string }) => {
    notify(t('games.tunetrace.scan.loading'));
    const loaded = await importDeck(deck);
    if (loaded.length && playCard(code, loaded).type !== 'song') {
      notify(t('games.tunetrace.scan.no_song'), 'error');
    }
  };

  return (
    <>
      <GameHelp i18nKey="games.tunetrace.info" />
      {round ? (
        <GameLayout maxWidth="sm">
          <RoundView
            round={round}
            decks={decks}
            onReveal={showSolution}
            onCorrect={correct}
            onNext={round.source === 'card' ? () => setScanning(true) : nextSong}
          />
        </GameLayout>
      ) : (
        <SetupLayout>
          <SetupView
            decks={decks}
            isReady={isReady}
            onPlay={(deck) => start({ type: 'playlist', deck })}
            onLoadMore={() => setLoadingMore(true)}
            onScan={() => start({ type: 'scan' })}
          />
        </SetupLayout>
      )}
      {scanning && (
        <CardScanner
          onScan={playCard}
          onClose={() => setScanning(false)}
          onUnknownDeck={(code, deck) => {
            setScanning(false);
            setMissing({ code, deck });
          }}
        />
      )}
      {loadingMore && <LoadDecksDialog decks={decks} onClose={() => setLoadingMore(false)} />}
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
