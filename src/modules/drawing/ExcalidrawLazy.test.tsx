// @vitest-environment happy-dom
import { act, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ExcalidrawLazy } from './ExcalidrawLazy';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const app = vi.hoisted(() => ({
  language: 'de',
  shown: [] as unknown[],
  embeddable: undefined as unknown,
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: app.language } }),
}));
vi.mock('./excalidrawLazyStyles', () => ({ ensureStyles: async () => {} }));
vi.mock('@excalidraw/excalidraw', () => ({
  useHandleLibrary: () => {},
  Excalidraw: (props: { langCode?: string; validateEmbeddable?: unknown }) => {
    app.shown.push(props.langCode);
    app.embeddable = props.validateEmbeddable;
    return null;
  },
}));

it("shows Excalidraw in the app's language, also after it is changed (#1358)", async () => {
  const root = createRoot(document.createElement('div'));
  const show = () =>
    act(async () =>
      root.render(
        <Suspense>
          <ExcalidrawLazy key={app.language} />
        </Suspense>,
      ),
    );
  await show();
  await vi.waitFor(() => expect(app.shown.at(-1)).toBe('de-DE'));
  app.language = 'en-US';
  await show();
  expect(app.shown.at(-1)).toBe('en');
  act(() => root.unmount());
});

it('embeds only links whose frame the content security policy allows (#1395)', async () => {
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <Suspense>
        <ExcalidrawLazy />
      </Suspense>,
    ),
  );
  await vi.waitFor(() => expect(app.embeddable).toEqual(['youtube.com', 'youtu.be']));
  act(() => root.unmount());
});
