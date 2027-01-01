/**
 * Stands in for `@excalidraw/mermaid-to-excalidraw` in the build (alias in `vite.config.ts`, #2597):
 * 3.4 MB that only turn Mermaid text into a diagram. Excalidraw pastes such text as text when this
 * rejects; its menu entry for the same is hidden in `drawingToolbarStyles.ts`.
 */
export const parseMermaidToExcalidraw = (): Promise<never> =>
  Promise.reject(new Error('Mermaid diagrams are not part of this app.'));
