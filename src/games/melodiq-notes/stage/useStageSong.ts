import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AlignProgress, AlignResult, ScoreSong } from '../../../modules/music-score';
import { useAutoAlign } from './useAutoAlign';
import { useStageMarks } from './useStageMarks';
import { companionErrorText } from '../../../lib/companion/companionErrorText';
import { isCompanionEnabled, type CompanionSong } from '../../../lib/companion/songScoresApi';
import type { CatalogScore } from './logic/scoreCatalog';
import {
  loadKaraokeVocals,
  loadSongScore,
  type RecordingSource,
  type ServerScoreLoad,
  type SongOrigin,
} from './serverScoreLoad';
import { musicXmlFile, saveToNotesLibrary } from './logic/notesLibrarySync';
import type { SaveTarget } from './logic/songLink';
import type { ScorePartSettings } from './logic/partSettings';
import type { TxtLyrics } from './logic/vocalLane';
import { useSongLoads } from './useSongLoads';
import { useStageParts } from './useStageParts';
import { alignRecordingInBrowser, createElementRecording } from './engine/browserRecording';
import type { StageEngine } from './engine/StageEngine';
import { defaultSeats } from './engine/players';
import { useExactRecordingUrl } from './useExactRecordingUrl';
import { readInstrument, rememberSong } from './logic/lastSession';
import { db, type StoredSheetMusic } from '../logic/db';
import { loadStoredSong } from '../logic/deviceSong';
import { downloadAlignedScore, readMusicXmlText, readScoreFile } from './loadScore';

export type { SongOrigin, RecordingSource };

export type AlignState =
  | { kind: 'none' }
  | { kind: 'running'; stage: Parameters<AlignProgress>[0]; fraction: number }
  /** `tuning` is known only right after aligning, not for marks loaded from the server. */
  | { kind: 'done'; tuning?: AlignResult['tuning'] }
  | { kind: 'failed'; error: string };

/** Which song is on the stage, where it came from, and the recording that plays with it. */
export function useStageSong(engine: StageEngine, initial: { title: string; xml: string }) {
  const { t } = useTranslation();
  // the first song is on stage from the first render (loading it again is harmless)
  const [first] = useState(() => {
    const loaded = readMusicXmlText(initial.xml, initial.title);
    engine.loadSong(loaded.song, defaultSeats(loaded.song, readInstrument()));
    return loaded;
  });
  const [song, setSong] = useState<ScoreSong | null>(first.song);
  const [xml, setXml] = useState<string | null>(first.xml);
  const [origin, setOrigin] = useState<SongOrigin | null>({
    kind: 'example',
    title: initial.title,
  });
  const { run, drop: dropLoad, isUntouched, loadingTitle, error, setFailure } = useSongLoads();
  const loading = loadingTitle !== null;
  const [recording, setRecording] = useState<RecordingSource | null>(null);
  const [align, setAlign] = useState<AlignState>({ kind: 'none' });
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [txtLyrics, setTxtLyrics] = useState<TxtLyrics | null>(null);
  // the `.txt` is timed to the song's mix: its lyrics only follow the stage with that recording
  useEffect(() => {
    engine.setLyrics(recording?.songMix ? txtLyrics : null);
  }, [engine, recording, txtLyrics]);
  // bumped by every change worth saving: a save only covers what was there when it started
  const revision = useRef(0);
  const unsaved = useCallback(() => {
    revision.current++;
    setSaved(false);
  }, []);
  const bar = useStageMarks(engine, song, unsaved);
  const { marks, offset, played, clear: clearMarks, applyStored, applyAlignment } = bar;
  const { aligner, mode: marksMode, edited } = bar;
  // the score file as opened, so the library gets the original (.mxl, .mid) rather than a copy
  const openedFile = useRef<File | null>(null);
  // bumped whenever the song or the recording changes; async results for an older one are dropped
  const generation = useRef(0);

  // a karaoke `.txt` on stage is stored already; only a new recording of it can be saved
  const stored = useMemo(() => {
    if (origin?.kind === 'notes') return { songId: origin.songId, scoreFile: origin.scoreFile };
    return origin?.kind === 'karaoke' ? { songId: origin.songId, scoreFile: null } : null;
  }, [origin]);

  const parts = useStageParts(engine, song, stored);
  const { seed: seedParts } = parts;

  const show = useCallback(
    (
      next: ScoreSong,
      nextXml: string | null,
      nextOrigin: SongOrigin,
      partSettings?: ScorePartSettings,
    ) => {
      generation.current++;
      openedFile.current = null;
      engine.loadSong(next, defaultSeats(next, readInstrument()));
      seedParts(next, partSettings);
      rememberSong(nextOrigin);
      setSong(next);
      setXml(nextXml);
      setOrigin(nextOrigin);
      setFailure(null);
      clearMarks();
      setAlign({ kind: 'none' });
      setSaved(false);
      setTxtLyrics(null);
    },
    [engine, clearMarks, seedParts, setFailure],
  );

  const replaceRecording = useCallback((next: RecordingSource | null) => {
    setRecording((prev) => {
      if (prev?.local && prev.url !== next?.url) URL.revokeObjectURL(prev.url);
      return next;
    });
  }, []);

  const loadExample = useCallback(
    (title: string, xmlText: string) =>
      run(title, async () => {
        const loaded = readMusicXmlText(xmlText, title);
        show(loaded.song, loaded.xml, { kind: 'example', title });
        replaceRecording(null);
      }),
    [run, show, replaceRecording],
  );

  /** Opens a score from the device library (folder import) and remembers it for the next visit. */
  const loadDeviceSong = useCallback(
    ({ id, title, fileName }: StoredSheetMusic) =>
      run(title, async (isWanted) => {
        const loaded = loadStoredSong(fileName, await db.songFiles.get(id));
        if (!isWanted()) return;
        show(loaded.song, loaded.xml, { kind: 'device', title: loaded.song.title, fileName });
        replaceRecording(null);
      }),
    [run, show, replaceRecording],
  );

  const loadFile = useCallback(
    (file: File) =>
      run(file.name, async (isWanted) => {
        const loaded = readScoreFile(file.name, await file.arrayBuffer());
        if (!isWanted()) return;
        show(loaded.song, loaded.xml, { kind: 'file', title: loaded.song.title });
        openedFile.current = file;
        replaceRecording(null);
      }),
    [run, show, replaceRecording],
  );

  /** Shows a score loaded from the companion server, unless another song was chosen meanwhile. */
  const loadFromServer = useCallback(
    (title: string, fetchScore: () => Promise<ServerScoreLoad>) =>
      run(title, async (isWanted) => {
        const {
          loaded,
          origin: next,
          recording: rec,
          marks: stored,
          parts: initial,
          lyrics,
        } = await fetchScore();
        if (!isWanted()) return;
        show(loaded.song, loaded.xml, next, initial);
        setTxtLyrics(lyrics ?? null);
        replaceRecording(rec);
        // straight from the server: nothing to save until something changes
        setSaved(true);
        // outdated marks play too; the recording panel offers to align them again
        if (stored) {
          applyStored(stored, next.kind === 'karaoke' ? 'karaoke' : 'notes');
          setAlign({ kind: 'done' });
        }
      }),
    [run, show, replaceRecording, applyStored],
  );

  /** Opens a Melodiq song's karaoke vocals with the song's mix and computed bar marks (#566). */
  const loadKaraoke = useCallback(
    (karaokeSong: CompanionSong) =>
      loadFromServer(karaokeSong.title, () => loadKaraokeVocals(karaokeSong)),
    [loadFromServer],
  );

  /** Opens a score from a song folder, with the song's mix when it has one. */
  const loadCatalogScore = useCallback(
    (item: CatalogScore) =>
      loadFromServer(item.song.title, () => loadSongScore(item.song, item.score)),
    [loadFromServer],
  );

  const setRecordingFile = useCallback(
    (file: File) => {
      generation.current++;
      dropLoad();
      replaceRecording({ name: file.name, url: URL.createObjectURL(file), local: true, file });
      clearMarks();
      setAlign({ kind: 'none' });
      setSaved(false);
    },
    [replaceRecording, clearMarks, dropLoad],
  );

  // the engine follows song, recording and its mapping
  const playUrl = useExactRecordingUrl(recording);
  useEffect(() => {
    if (!song || !playUrl) {
      engine.setRecording(null);
      return;
    }
    const rec = createElementRecording(playUrl, song, played, offset);
    engine.setRecording(rec);
    return () => {
      rec.pause();
      rec.element.removeAttribute('src');
    };
  }, [engine, song, playUrl, played, offset]);

  const alignNow = useCallback(async () => {
    if (!song || !recording) return;
    const startedAs = generation.current;
    const current = () => startedAs === generation.current;
    setAlign({ kind: 'running', stage: 'analyse', fraction: 0 });
    try {
      const data = await (await fetch(recording.url)).arrayBuffer();
      const result = await alignRecordingInBrowser(data, song, (stage, fraction) => {
        if (current()) setAlign({ kind: 'running', stage, fraction });
      });
      if (!current()) return;
      applyAlignment(song, result);
      unsaved();
      setAlign({ kind: 'done', tuning: result.tuning });
    } catch (e) {
      if (current()) setAlign({ kind: 'failed', error: companionErrorText(t, e) });
    }
  }, [song, recording, applyAlignment, unsaved, t]);

  /** Everything goes to the song folder (#568): the score if missing, a recording, the marks. */
  const saveToServer = useCallback(
    async (target?: SaveTarget) => {
      if (!song) return;
      const savingAs = generation.current;
      const savedRevision = revision.current;
      setSaving(true);
      try {
        const result = await saveToNotesLibrary({
          stored,
          title: song.title,
          artist: song.artist,
          scoreFile: openedFile.current,
          xml,
          recordingFile: recording?.file ?? null,
          // marks for the song's mix name no recording
          recordingName: recording && !recording.file && !recording.songMix ? recording.name : null,
          marks,
          offsetSec: offset,
          marksMeta: { aligner, mode: marksMode, edited },
          target,
        });
        if (savingAs !== generation.current) return;
        if (result.scoreFile) {
          setOrigin({
            kind: 'notes',
            title: song.title,
            songId: result.songId,
            scoreFile: result.scoreFile,
          });
        }
        // the recording keeps playing from its object URL, but counts as stored now
        if (recording?.file && result.recordingName) {
          setRecording({ name: result.recordingName, url: recording.url, local: true });
        }
        // a correction made during the upload is not on the server yet
        if (savedRevision === revision.current) setSaved(true);
      } catch (e) {
        setFailure(e);
      } finally {
        setSaving(false);
      }
    },
    [song, stored, xml, marks, offset, recording, aligner, marksMode, edited, setFailure],
  );

  // a stored score only needs marks or a recording; anything else needs its MusicXML to upload
  const canSaveToServer = !!song && isCompanionEnabled() && (!!stored || !!xml);

  /** The score on stage as a file: the one opened, else its MusicXML. */
  const currentScoreFile = useCallback(
    () => openedFile.current ?? (xml && song ? musicXmlFile(xml, song.title) : null),
    [xml, song],
  );

  const exportScore = useCallback(() => {
    if (song && xml && played) downloadAlignedScore(song, xml, played, offset);
  }, [song, xml, played, offset]);

  useAutoAlign({ loading, hasSong: !!song, recording, hasMarks: !!marks, align, alignNow });

  return {
    song,
    origin,
    error,
    loading,
    /** Title of the song being loaded, null when none is. */
    loadingTitle,
    isUntouched,
    recording,
    marks,
    played,
    quality: bar.quality,
    mode: bar.mode,
    stale: bar.stale,
    edited: bar.edited,
    pins: bar.pins,
    offset,
    align,
    saved,
    saving,
    canExport: !!xml && !!played,
    loadExample,
    loadFile,
    loadDeviceSong,
    loadCatalogScore,
    loadKaraoke,
    setRecordingFile,
    alignNow,
    saveToServer,
    canSaveToServer,
    /** The score is not on the server yet: saving asks which song it goes to (#563). */
    needsSaveTarget: !stored,
    parts,
    currentScoreFile,
    exportScore,
    nudge: bar.nudge,
    setOffsetSec: bar.setOffsetSec,
    pinBarNow: bar.pinBarNow,
    chooseMode: bar.chooseMode,
    clearError: () => setFailure(null),
  };
}

export type StageSongState = ReturnType<typeof useStageSong>;
