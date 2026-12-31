/**
 * Scoreboard, cover and "<name> fertig" for several sheets on one device [ID: GAME-QWIXX-TABLE-BAR]
 */
import React, { useState } from 'react';
import { Chip, Fab, Stack } from '@mui/material';
import EditIcon from '@mui/icons-material/EditRounded';
import { useTranslation } from 'react-i18next';
import { RenamePlayerDialog } from '../../../modules/player-management';
import { HandoverCover, SwitchPlayerButton } from '../../../modules/pass-and-play';
import { QwixxStickyAction } from './QwixxStickyAction';
import type { useQwixxLocalTable } from '../useQwixxLocalTable';

type LocalTable = ReturnType<typeof useQwixxLocalTable>;

export const QwixxTableBar: React.FC<{ table: LocalTable }> = ({ table }) => {
  const { t } = useTranslation();
  const [renaming, setRenaming] = useState<number | null>(null);
  const { scores, activeId, players, handover } = table;
  if (scores.length < 2) return null;
  const pick = (id: string) => {
    handover.startSwitch();
    handover.retarget(id);
  };
  return (
    <>
      <Stack direction="row" gap={0.75} flexWrap="wrap" justifyContent="center" mb={1}>
        {scores.map((s, index) => (
          <Chip
            key={s.id}
            label={`${s.name} · ${s.total}`}
            color={s.id === activeId ? 'primary' : 'default'}
            variant={s.id === activeId ? 'filled' : 'outlined'}
            // A tap on the open sheet's player renames them; the others open their sheet.
            {...(s.id === activeId
              ? {
                  icon: <EditIcon sx={{ fontSize: 16 }} />,
                  title: t('lobby.renamePlayer', { name: s.name }),
                  onClick: () => setRenaming(index),
                }
              : { onClick: () => pick(s.id) })}
            sx={{ minHeight: 44, fontWeight: 700 }}
          />
        ))}
      </Stack>
      <RenamePlayerDialog
        players={scores}
        index={renaming}
        onRename={(index, name) =>
          table.renamePlayers(table.names.map((n, i) => (i === index ? name : n)))
        }
        onClose={() => setRenaming(null)}
      />
      {handover.coveredFor && (
        <HandoverCover
          player={handover.coveredFor}
          players={players}
          onReveal={handover.reveal}
          onRetarget={handover.retarget}
          onCancel={handover.cancel}
        />
      )}
    </>
  );
};

/** "<name> fertig" at the end of the sheet, kept in reach of the thumb while scrolling. */
export const QwixxTableSwitch: React.FC<{ table: LocalTable }> = ({ table }) => {
  const { t } = useTranslation();
  const { scores, activeId, handover, isOver, resultShown } = table;
  // With the ranking on screen nobody has a turn to finish; the chips still open every sheet.
  if (scores.length < 2 || resultShown) return null;
  const current = scores.find((s) => s.id === activeId);
  return (
    <QwixxStickyAction>
      <SwitchPlayerButton onClick={handover.startSwitch} currentName={current?.name} />
      {isOver && (
        <Fab
          variant="extended"
          onClick={table.showResult}
          sx={{ minHeight: 48, fontWeight: 800, textTransform: 'none' }}
        >
          {t('games.qwixx.local_show_result')}
        </Fab>
      )}
    </QwixxStickyAction>
  );
};
