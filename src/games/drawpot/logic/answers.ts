/**
 * Checks what a pot server answers before it is shown or stored [ID: DRAWPOT-ANSWERS]
 *
 * A link can name any server (`?server=`), so an answer may be hostile, broken or from another
 * version (#2352). Each check covers the fields the app shows, formats or stores.
 */
import { isRecord } from '../../../lib/utils/isRecord';
import type {
  CreateDrawPotResponse,
  DrawResponse,
} from '../../../../server/src/plugins/drawpot/core/types';
import type { DrawPotAdminView, DrawPotPublicView, DrawRecord } from './api';

/** The latest time a `Date` knows; formatting a later one throws. */
const MAX_TIME = 8.64e15;

const isText = (v: unknown): v is string => typeof v === 'string';
const isCount = (v: unknown): v is number => typeof v === 'number';
const isListOf = <T>(v: unknown, isItem: (item: unknown) => item is T): v is T[] =>
  Array.isArray(v) && v.every(isItem);

/** A time in milliseconds that can be formatted. */
export const isTime = (v: unknown): v is number => typeof v === 'number' && Math.abs(v) <= MAX_TIME;

const isDraw = (v: unknown): v is DrawRecord => isRecord(v) && isText(v.label) && isTime(v.at);

export const isDrawList = (v: unknown): v is DrawRecord[] => isListOf(v, isDraw);

type PotEntry = DrawPotAdminView['entries'][number];
const isEntry = (v: unknown): v is PotEntry => isRecord(v) && isText(v.id) && isText(v.label);

/** The fields both views have; `entries` differ. */
const isPot = (v: unknown): v is Record<string, unknown> =>
  isRecord(v) &&
  isText(v.title) &&
  isText(v.description) &&
  isTime(v.expiresAt) &&
  isRecord(v.settings) &&
  isText(v.settings.mode) &&
  isCount(v.totalEntries) &&
  isCount(v.remainingCount);

export const isPublicView = (v: unknown): v is DrawPotPublicView =>
  isPot(v) &&
  (v.entries === null || isListOf(v.entries, isEntry)) &&
  (v.drawsLeft === null || isCount(v.drawsLeft)) &&
  isDrawList(v.myDraws);

type LoggedDraw = DrawPotAdminView['draws'][number];
const isLoggedDraw = (v: unknown): v is LoggedDraw =>
  isRecord(v) && isText(v.participantId) && (v.label === null || isText(v.label)) && isTime(v.at);

export const isAdminView = (v: unknown): v is DrawPotAdminView =>
  isPot(v) &&
  isListOf(v.entries, isEntry) &&
  isTime(v.createdAt) &&
  isCount(v.drawCount) &&
  isCount(v.participantCount) &&
  isListOf(v.draws, isLoggedDraw);

export const isDrawResponse = (v: unknown): v is DrawResponse =>
  isRecord(v) && isDraw(v.draw) && isPublicView(v.pot);

export const isCreateResponse = (v: unknown): v is CreateDrawPotResponse =>
  isRecord(v) && isText(v.id) && isText(v.adminKey) && isTime(v.expiresAt);

export const isDeleted = (v: unknown): v is { ok: true } => isRecord(v) && v.ok === true;
