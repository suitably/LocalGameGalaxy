/**
 * Create form state for a new draw pot [ID: DRAWPOT-CREATE-FORM]
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CLOUD_BACKEND,
  drawPotApi,
  DrawPotApiError,
  potPath,
  serverOf,
  type DrawPotBackend,
  type DrawPotSettings,
} from '../logic/api';
import {
  getHelperToken,
  getHelperUrl,
  isHelperActive,
} from '../../../lib/companion/companionSettings';
import {
  clearPotDraft,
  loadPotDraft,
  savePotDraft,
  type CreatePotFields,
} from '../logic/createDraft';
import { replacePage } from '../../../lib/webBack';
import { duplicateLabels, MAX_ENTRIES, parseEntries } from '../logic/entries';
import { saveHosted } from '../logic/localStore';

type CreateFormProblem = 'title' | 'entries' | 'tooMany' | 'santaMin' | 'santaDuplicates' | null;

export function useCreatePotForm() {
  const navigate = useNavigate();
  // offered only when a server is connected (it has a token): creating a pot there needs it
  const companionUrl = isHelperActive() && getHelperToken() ? getHelperUrl() : '';
  const [fields, setFields] = useState(loadPotDraft);
  const { title, description, entriesText, mode, removeDrawn, multiDraw, maxDraws } = fields;
  const { hostSeesResults, showEntries } = fields;
  // a kept form may name a server that is no longer connected
  const target = companionUrl ? fields.target : 'cloud';
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<DrawPotApiError['code'] | null>(null);
  const [touched, setTouched] = useState(false);

  useEffect(() => savePotDraft(fields), [fields]);
  const setField =
    <K extends keyof CreatePotFields>(key: K) =>
    (value: CreatePotFields[K]) =>
      setFields((prev) => ({ ...prev, [key]: value }));

  const entries = useMemo(() => parseEntries(entriesText), [entriesText]);
  const duplicates = useMemo(() => duplicateLabels(entries), [entries]);

  const problem: CreateFormProblem = !title.trim()
    ? 'title'
    : entries.length === 0
      ? 'entries'
      : entries.length > MAX_ENTRIES
        ? 'tooMany'
        : mode === 'secret-santa' && entries.length < 2
          ? 'santaMin'
          : mode === 'secret-santa' && duplicates.length > 0
            ? 'santaDuplicates'
            : null;

  const settings: DrawPotSettings = {
    mode,
    removeDrawn,
    maxDrawsPerParticipant: multiDraw ? maxDraws : 1,
    hostSeesResults,
    showEntries,
  };

  const appendEntries = (text: string) =>
    setFields((prev) => {
      const before = prev.entriesText.replace(/\s+$/, '');
      return { ...prev, entriesText: before ? `${before}\n${text}` : text };
    });

  async function submit() {
    setTouched(true);
    if (problem || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const backend: DrawPotBackend =
        target === 'companion'
          ? { kind: 'companion', url: companionUrl.replace(/\/+$/, '') }
          : CLOUD_BACKEND;
      const res = await drawPotApi.create(backend, {
        title: title.trim(),
        description,
        entries,
        settings,
      });
      saveHosted({
        id: res.id,
        server: serverOf(backend),
        adminKey: res.adminKey,
        title: title.trim(),
        mode,
        createdAt: Date.now(),
        expiresAt: res.expiresAt,
      });
      clearPotDraft();
      const adminPage = potPath('admin', res.id, serverOf(backend));
      replacePage(() => navigate(adminPage, { replace: true }));
    } catch (e) {
      setSubmitError(e instanceof DrawPotApiError ? e.code : 'network');
      setSubmitting(false);
    }
  }

  return {
    companionUrl,
    target,
    setTarget: setField('target'),
    title,
    setTitle: setField('title'),
    description,
    setDescription: setField('description'),
    entriesText,
    setEntriesText: setField('entriesText'),
    appendEntries,
    mode,
    setMode: setField('mode'),
    removeDrawn,
    setRemoveDrawn: setField('removeDrawn'),
    multiDraw,
    setMultiDraw: setField('multiDraw'),
    maxDraws,
    setMaxDraws: setField('maxDraws'),
    hostSeesResults,
    setHostSeesResults: setField('hostSeesResults'),
    showEntries,
    setShowEntries: setField('showEntries'),
    entries,
    duplicates,
    problem,
    touched,
    submitting,
    submitError,
    submit,
  };
}

export type CreatePotForm = ReturnType<typeof useCreatePotForm>;
