import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ExcalidrawImperativeAPI, LibraryItems } from '@excalidraw/excalidraw/types';
import type {
  LibraryPersistenceAdapter,
  LibraryPersistedData,
} from '@excalidraw/excalidraw/data/library';
import { useTranslation } from 'react-i18next';
import { ensureStyles } from './excalidrawLazyStyles';
import { storage, STORAGE_KEYS } from '../../lib/storage';

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string;
  }
}

/** Excalidraw's code for the app's language; it loads those texts as a chunk of our own build. */
const excalidrawLanguage = (language = ''): string => (language.startsWith('de') ? 'de-DE' : 'en');

type ExcalidrawLazyProps = Record<string, unknown> & {
  /** Must be stable. Told whether Excalidraw shows its phone layout. */
  onMobileChange?: (isMobile: boolean) => void;
};

export const ExcalidrawLazy = React.lazy(async () => {
  // fonts come from our own host (copied by vite.config.ts), not from esm.sh (#645)
  window.EXCALIDRAW_ASSET_PATH = `${import.meta.env.BASE_URL}excalidraw/`;
  await ensureStyles();
  const module = await import('@excalidraw/excalidraw');
  if (!module?.Excalidraw) {
    throw new Error('Failed to load Excalidraw module.');
  }

  const ExcalidrawComponent = module.Excalidraw;
  // older builds may not export the hook; a no-op keeps the call unconditional
  const useHandleLibrary: typeof module.useHandleLibrary = module.useHandleLibrary ?? (() => {});

  const adapter: LibraryPersistenceAdapter = {
    load: async () => {
      try {
        const stored = storage.getJson<LibraryItems | LibraryPersistedData | null>(
          STORAGE_KEYS.EXCALIDRAW_LIBRARY,
          null,
        );
        if (stored) {
          if (Array.isArray(stored)) {
            return { libraryItems: stored };
          }
          if ('libraryItems' in stored && stored.libraryItems) {
            return { libraryItems: stored.libraryItems };
          }
        }
        return null;
      } catch (err) {
        console.warn('Failed to load Excalidraw library from storage', err);
      }
      return null;
    },
    save: async (libraryData: LibraryPersistedData) => {
      try {
        storage.setJson(STORAGE_KEYS.EXCALIDRAW_LIBRARY, libraryData);
      } catch (err) {
        console.warn('Failed to save Excalidraw library to storage', err);
      }
    },
  };

  /** Rendered inside Excalidraw, where it tells which of its two layouts it shows. */
  const LayoutReporter = ({ onMobileChange }: { onMobileChange: (isMobile: boolean) => void }) => {
    const { isMobile } = module.useDevice().editor;
    useEffect(() => onMobileChange(isMobile), [isMobile, onMobileChange]);
    return null;
  };

  const ExcalidrawWithLibrary: React.FC<ExcalidrawLazyProps> = ({ onMobileChange, ...props }) => {
    const { i18n } = useTranslation();
    const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
    const excalidrawAPIRef = useRef(props.excalidrawAPI);
    excalidrawAPIRef.current = props.excalidrawAPI;

    const handleApi = useCallback((instance: ExcalidrawImperativeAPI) => {
      setApi((prev) => (prev === instance ? prev : instance));
      if (typeof excalidrawAPIRef.current === 'function') {
        (excalidrawAPIRef.current as (api: ExcalidrawImperativeAPI) => void)(instance);
      }
    }, []);

    useHandleLibrary({ excalidrawAPI: api, adapter });

    // one element for all renders: Excalidraw renders again whenever its children change
    const reporter = useMemo(
      () => (onMobileChange ? <LayoutReporter onMobileChange={onMobileChange} /> : null),
      [onMobileChange],
    );

    return (
      <ExcalidrawComponent
        {...props}
        langCode={excalidrawLanguage(i18n.language)}
        // No frames: every player's device would load them unasked. A pasted link stays text, a link
        // embed already in a drawing shows as a box (#2142); `iframe` elements: excalidrawScene.ts
        validateEmbeddable={false}
        excalidrawAPI={handleApi}
        libraryReturnUrl={typeof window !== 'undefined' ? window.location.href : undefined}
      >
        {reporter}
      </ExcalidrawComponent>
    );
  };

  return { default: ExcalidrawWithLibrary };
});
