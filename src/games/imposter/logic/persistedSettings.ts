import type { ImposterSetupSettings } from '../hooks/useImposterSetupState';

/** Loose guard: an object whose `selectedCategoryIds` is an array (the only field iterated). */
export function isImposterSettings(v: unknown): v is ImposterSetupSettings {
  if (typeof v !== 'object' || v === null) return false;
  return Array.isArray((v as { selectedCategoryIds?: unknown }).selectedCategoryIds);
}
