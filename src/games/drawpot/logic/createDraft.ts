/** The form of a draw pot that is not created yet, kept on this device [ID: DRAWPOT-CREATE-DRAFT] */
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { isRecord } from '../../../lib/utils/isRecord';
import type { DrawPotMode } from './api';

/** Where the pot is stored: Nexumia cloud (Cloudflare) or the user's own Nexumia server. */
type PotTarget = 'cloud' | 'companion';

export interface CreatePotFields {
  target: PotTarget;
  title: string;
  description: string;
  entriesText: string;
  mode: DrawPotMode;
  removeDrawn: boolean;
  multiDraw: boolean;
  /** Null = unlimited. */
  maxDraws: number | null;
  hostSeesResults: boolean;
  showEntries: boolean;
}

export const EMPTY_POT_FIELDS: CreatePotFields = {
  target: 'cloud',
  title: '',
  description: '',
  entriesText: '',
  mode: 'pot',
  removeDrawn: true,
  multiDraw: false,
  maxDraws: 3,
  hostSeesResults: false,
  showEntries: false,
};

/** The kept form; a missing or malformed field has its default. */
export function loadPotDraft(): CreatePotFields {
  const stored = storage.getJson<unknown>(STORAGE_KEYS.DRAWPOT_DRAFT, null);
  if (!isRecord(stored)) return EMPTY_POT_FIELDS;
  const kept = <T>(key: keyof CreatePotFields, isValid: (value: unknown) => boolean): T =>
    (isValid(stored[key]) ? stored[key] : EMPTY_POT_FIELDS[key]) as T;
  const isText = (value: unknown) => typeof value === 'string';
  const isFlag = (value: unknown) => typeof value === 'boolean';
  return {
    target: kept('target', (v) => v === 'cloud' || v === 'companion'),
    title: kept('title', isText),
    description: kept('description', isText),
    entriesText: kept('entriesText', isText),
    mode: kept('mode', (v) => v === 'pot' || v === 'secret-santa'),
    removeDrawn: kept('removeDrawn', isFlag),
    multiDraw: kept('multiDraw', isFlag),
    maxDraws: kept('maxDraws', (v) => v === null || (Number.isInteger(v) && Number(v) > 0)),
    hostSeesResults: kept('hostSeesResults', isFlag),
    showEntries: kept('showEntries', isFlag),
  };
}

/** Keeps the form; once nothing is typed in it any more, the next one starts fresh. */
export function savePotDraft(fields: CreatePotFields): void {
  const typed = [fields.title, fields.description, fields.entriesText].some((text) => text.trim());
  if (typed) storage.setJson(STORAGE_KEYS.DRAWPOT_DRAFT, fields);
  else clearPotDraft();
}

export const clearPotDraft = (): void => storage.remove(STORAGE_KEYS.DRAWPOT_DRAFT);
