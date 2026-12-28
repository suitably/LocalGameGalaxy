import React, { useState } from 'react';
import { Alert, Dialog, DialogTitle, DialogContent, DialogActions, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { InstalledGamesTab } from './InstalledGamesTab';
import { LocalGamesSection } from './LocalGamesSection';
import { EditGameDialog } from './EditGameDialog';
import { ImportWorkshopDialog } from './ImportWorkshopDialog';
import { useGameManager, type GameSource, type ManagerNotice } from '../../hooks/useGameManager';
import { exportGameAsJson, exportGameAsPcio } from '../../logic/tabletopExporter';
import { ShareBlockedError } from '../../logic/shareRules';
import type { TabletopGameDefinition } from '../../logic/types';

interface GameManagerDialogProps {
  open: boolean;
  onClose: () => void;
  onPlayParty: (id: string) => void;
  onPlayLocal: (id: string) => void;
  /** Opens the Workshop import with this item filled in. */
  initialWorkshopId?: string | null;
}

const FAILED_TEXT = {
  error: 'games.tabletop.server_save_failed',
  store_failed: 'games.tabletop.device_save_failed',
  import_failed: 'games.tabletop.folder_import_failed',
  delete_failed: 'games.tabletop.delete_failed',
} as const;

export const GameManagerDialog: React.FC<GameManagerDialogProps> = ({
  open,
  onClose,
  onPlayParty,
  onPlayLocal,
  initialWorkshopId,
}) => {
  const { t } = useTranslation();
  const manager = useGameManager(open);
  const { server } = manager;
  const [workshopOpen, setWorkshopOpen] = useState(Boolean(initialWorkshopId));

  const noticeText = (n: ManagerNotice) => {
    if (n.kind === 'share_blocked') return t('games.tabletop.workshop.share_blocked');
    if ('error' in n) return t(FAILED_TEXT[n.kind], { error: n.error });
    return t(`games.tabletop.server_${n.kind}`, { name: n.name });
  };

  /** The card actions, bound to where the listed games live. */
  const handlersFor = (source: GameSource) => {
    const withFull = (action: (game: TabletopGameDefinition) => void) => async (id: string) => {
      const full = await manager.fetchFull(id, source);
      if (!full) return;
      try {
        action(full);
      } catch (e) {
        if (!(e instanceof ShareBlockedError)) throw e;
        manager.showNotice({ kind: 'share_blocked' });
      }
    };
    return {
      onPlayParty: async (id: string) => {
        if (!(await manager.prepareToPlay(id, source))) return;
        onPlayParty(id);
        onClose();
      },
      onPlayLocal: async (id: string) => {
        if (!(await manager.prepareToPlay(id, source))) return;
        onPlayLocal(id);
        onClose();
      },
      onEdit: (id: string) => void manager.startEdit(id, source),
      onExportJson: withFull(exportGameAsJson),
      onExportPcio: withFull(exportGameAsPcio),
      onDelete: (id: string) => void manager.remove(id, source),
    };
  };

  const handleOpenLocalFolder = async () => {
    const id = await manager.importLocalFolder();
    if (id === null) return;
    onPlayLocal(id);
    onClose();
  };

  return (
    <>
      <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
        <DialogTitle sx={{ pb: 1 }}>{t('games.tabletop.manager_title')}</DialogTitle>

        <DialogContent dividers sx={{ pt: 2.5 }}>
          {manager.notice && (
            <Alert
              severity={
                manager.notice.kind === 'saved' || manager.notice.kind === 'saved_copy'
                  ? 'success'
                  : 'error'
              }
              onClose={manager.clearNotice}
              sx={{ mb: 2 }}
            >
              {noticeText(manager.notice)}
            </Alert>
          )}
          <InstalledGamesTab
            games={server.games}
            loading={server.loading}
            refreshing={server.refreshing}
            error={server.error}
            serverConnected={server.serverConnected}
            supportsLocalFolder={server.supportsLocalFolder}
            onRefresh={server.refresh}
            onOpenLocalFolder={handleOpenLocalFolder}
            onImportWorkshop={() => {
              manager.cancelOpening();
              setWorkshopOpen(true);
            }}
            busyId={manager.busyId}
            opening={manager.opening}
            {...handlersFor('server')}
          />
          <LocalGamesSection
            games={manager.localGames}
            serverConnected={server.serverConnected}
            busyId={manager.busyId}
            opening={manager.opening}
            onSaveToServer={(id) => void manager.saveToServer(id)}
            {...handlersFor('local')}
          />
        </DialogContent>

        <DialogActions>
          <Button onClick={onClose} variant="outlined">
            {t('common.close')}
          </Button>
        </DialogActions>
      </Dialog>

      <EditGameDialog
        open={Boolean(manager.editing)}
        game={manager.editing}
        error={manager.editNotice && noticeText(manager.editNotice)}
        onClose={manager.cancelEdit}
        onSave={manager.saveEdit}
      />

      <ImportWorkshopDialog
        open={workshopOpen}
        initialUrl={initialWorkshopId ?? ''}
        onClose={() => {
          setWorkshopOpen(false);
          void server.reload();
          manager.reloadLocal();
        }}
        onPlayGame={(id) => {
          onPlayLocal(id);
          onClose();
        }}
      />
    </>
  );
};
