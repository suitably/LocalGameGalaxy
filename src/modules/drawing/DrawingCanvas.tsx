import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress } from '@mui/material';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import { useTranslation } from 'react-i18next';
import { LoadingState } from '../../components/common/LoadingState';
import { ensureDrawMetadata, parseSceneData, type ExcalidrawScenePayload } from './excalidrawScene';
import { DrawingToolbar } from './DrawingToolbar';
import { ExcalidrawLazy } from './ExcalidrawLazy';
import { withPencil } from './drawingTools';
import { excalidrawToolIconSx, replacedExcalidrawChromeSx } from './drawingToolbarStyles';
import { useDrawingTools, type DrawingCanvasApi } from './useDrawingTools';
import {
  SHORT_LANDSCAPE_MEDIA,
  drawingCanvasActionsSx,
  drawingCanvasAlertSx,
  drawingCanvasGridSx,
  drawingCanvasHeaderSx,
} from './drawingCanvasLayout';

export interface DrawingCanvasProps {
  initialCanvasData?: string | null;
  onSubmit: (canvasData: string) => Promise<void>;
  loading?: boolean;
  submitButtonLabel?: string;
  /** Shown above the canvas; beside it, with the submit button, on a short landscape screen. */
  header?: React.ReactNode;
}

export const DrawingCanvas: React.FC<DrawingCanvasProps> = ({
  initialCanvasData,
  onSubmit,
  loading = false,
  submitButtonLabel,
  header,
}) => {
  const { t } = useTranslation();
  const [feedback, setFeedback] = useState<{
    type: 'error' | 'warning' | 'success';
    text: string;
  } | null>(null);
  const initialScene = useMemo(() => parseSceneData(initialCanvasData), [initialCanvasData]);
  const latestSceneRef = useRef<ExcalidrawScenePayload>(initialScene);
  const serializedSceneRef = useRef<string>('');
  const hasInitializedScene = useRef<boolean>(false);
  const [excalidrawAPI, setExcalidrawAPI] = useState<DrawingCanvasApi | null>(null);
  // Excalidraw's own answer to "is this a phone?", so exactly one of the two toolbars shows
  const [isMobile, setIsMobile] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const tools = useDrawingTools(excalidrawAPI, containerRef);
  // Excalidraw applies this after mounting; a tool set through its API before that is lost
  const initialData = useMemo(
    () => withPencil(initialScene) as unknown as Record<string, unknown>,
    [initialScene],
  );

  const handleExcalidrawInit = useCallback((api: unknown) => {
    if (!api) return;
    setExcalidrawAPI(api as DrawingCanvasApi);
  }, []);

  const serializeScene = useCallback((scene: ExcalidrawScenePayload) => {
    try {
      return JSON.stringify(scene);
    } catch (error) {
      console.warn('Failed to serialize scene', error);
      return null;
    }
  }, []);

  useEffect(() => {
    latestSceneRef.current = initialScene;
    const serialized = serializeScene(initialScene);
    if (serialized) {
      serializedSceneRef.current = serialized;
    }
  }, [initialScene, serializeScene]);

  useEffect(() => {
    if (!excalidrawAPI || typeof excalidrawAPI.updateScene !== 'function') {
      return;
    }

    const incomingScene = parseSceneData(initialCanvasData);
    const serializedIncoming = serializeScene(incomingScene);
    if (serializedIncoming == null) {
      return;
    }

    if (!hasInitializedScene.current) {
      hasInitializedScene.current = true;
      latestSceneRef.current = incomingScene;
      serializedSceneRef.current = serializedIncoming;
      excalidrawAPI.updateScene(withPencil(incomingScene));
      return;
    }

    if (serializedIncoming !== serializedSceneRef.current) {
      latestSceneRef.current = incomingScene;
      serializedSceneRef.current = serializedIncoming;
      excalidrawAPI.updateScene(withPencil(incomingScene));
    }
  }, [initialCanvasData, excalidrawAPI, serializeScene]);

  const handleSubmit = async () => {
    const scene = latestSceneRef.current;
    const cleanElements = Array.isArray(scene?.elements)
      ? scene.elements.filter(
          (element) => element && !element.isDeleted && element.type !== 'selection',
        )
      : [];

    if (cleanElements.length === 0) {
      setFeedback({
        type: 'warning',
        text: t('guessart.canvasEmptyWarning'),
      });
      return;
    }

    const payload = JSON.stringify({
      elements: cleanElements,
      appState: {
        ...(scene.appState || {}),
        selectedElementIds: {},
        selectedGroupIds: {},
        editingElement: null,
        draggingElement: null,
        selectedLinearElement: null,
        editingLinearElement: null,
        selectionElement: null,
        collaborators: [],
        viewModeEnabled: false,
      },
      files: scene.files || {},
    });

    try {
      await onSubmit(payload);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : t('guessart.genericError'),
      });
    }
  };

  const hasHeader = header != null;

  return (
    <Box sx={drawingCanvasGridSx(hasHeader)}>
      {hasHeader && <Box sx={drawingCanvasHeaderSx}>{header}</Box>}
      <Box
        sx={{
          gridArea: 'canvas',
          minHeight: 0,
          border: '1px solid',
          borderColor: 'divider',
          bgcolor: 'background.paper',
          position: 'relative',
          borderRadius: 2,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {isMobile && <DrawingToolbar state={tools.state} actions={tools.actions} />}
        <Box
          ref={containerRef}
          onPointerDownCapture={tools.onPointerDownCapture}
          sx={{
            position: 'relative',
            flexGrow: 1,
            minHeight: 0,
            ...excalidrawToolIconSx,
            ...(isMobile &&
              replacedExcalidrawChromeSx(['freedraw', 'eraser'].includes(tools.state.tool))),
          }}
        >
          <React.Suspense fallback={<LoadingState size={32} fullHeight />}>
            <ExcalidrawLazy
              excalidrawAPI={handleExcalidrawInit}
              initialData={initialData}
              onMobileChange={setIsMobile}
              onChange={(
                elements: readonly Record<string, unknown>[],
                appState: Record<string, unknown> | null,
                files: Record<string, unknown> | null,
              ) => {
                const mergedAppState = {
                  ...(latestSceneRef.current?.appState || {}),
                  ...(appState || {}),
                };
                const mergedFiles = files || latestSceneRef.current?.files || {};
                const normalizedScene = ensureDrawMetadata({
                  elements,
                  appState: mergedAppState,
                  files: mergedFiles,
                });
                latestSceneRef.current = normalizedScene;
                tools.onAppStateChange(appState);
                const serialized = serializeScene(normalizedScene);
                if (serialized) {
                  serializedSceneRef.current = serialized;
                }
              }}
              viewModeEnabled={false}
            />
          </React.Suspense>
        </Box>
      </Box>

      <Box sx={drawingCanvasActionsSx(hasHeader)}>
        {feedback && (
          <Alert
            severity={feedback.type}
            onClose={() => setFeedback(null)}
            sx={drawingCanvasAlertSx(hasHeader)}
          >
            {feedback.text}
          </Alert>
        )}
        <Button
          variant="contained"
          color="primary"
          size="medium"
          fullWidth
          onClick={handleSubmit}
          disabled={loading}
          endIcon={loading ? null : <SendRoundedIcon />}
          sx={{
            py: { xs: 1, sm: 1.5 },
            fontWeight: 700,
            fontSize: { xs: '0.95rem', sm: '1.05rem' },
            ...(hasHeader && { [SHORT_LANDSCAPE_MEDIA]: { py: 1, fontSize: '0.95rem' } }),
          }}
        >
          {loading ? (
            <CircularProgress size={20} color="inherit" />
          ) : (
            (submitButtonLabel ?? t('guessart.submitDrawing'))
          )}
        </Button>
      </Box>
    </Box>
  );
};
