/**
 * Errors of the Spieltisch with a text in the app's language [ID: GAME-TABLETOP-ERRORS]
 *
 * The logic throws a code; the screen that shows it asks for the text (#1554). The English
 * `message` is for the console only.
 */
import type { TFunction } from 'i18next';
import { companionErrorText } from '../../../lib/companion/companionErrorText';

export type TabletopErrorCode =
  | 'folder_unsupported'
  | 'folder_no_json'
  | 'archive_no_game'
  | 'archive_broken'
  | 'invalid_game_file'
  | 'image_http'
  | 'file_not_saved'
  | 'save_not_found'
  | 'game_not_found';

export class TabletopError extends Error {
  readonly code: TabletopErrorCode;
  /** What the text names: the technical reason or an HTTP status. */
  readonly detail: string;
  /** The file the text is about, where there is one. */
  readonly fileName: string;
  constructor(code: TabletopErrorCode, detail = '', fileName = '') {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'TabletopError';
    this.code = code;
    this.detail = detail;
    this.fileName = fileName;
  }
}

/** Wraps what a library threw; an error that already has a code keeps it. */
export const asTabletopError = (code: TabletopErrorCode, cause: unknown): TabletopError =>
  cause instanceof TabletopError
    ? cause
    : new TabletopError(code, cause instanceof Error ? cause.message : String(cause));

/** The text to show for anything that was thrown. */
export function tabletopErrorText(error: unknown, t: TFunction): string {
  if (error instanceof TabletopError) {
    return t(`games.tabletop.errors.${error.code}`, {
      detail: error.detail,
      file: error.fileName,
    });
  }
  return companionErrorText(t, error);
}
