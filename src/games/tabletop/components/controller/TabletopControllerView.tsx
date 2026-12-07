import React, { useMemo, useState } from 'react';
import { Box, Paper, Typography, ToggleButtonGroup, ToggleButton, Chip } from '@mui/material';
import PanToolIcon from '@mui/icons-material/PanToolRounded';
import MapIcon from '@mui/icons-material/MapRounded';
import PersonPinIcon from '@mui/icons-material/PersonPinCircleRounded';
import { useTranslation } from 'react-i18next';
import type { TabletopGameState, TabletopAction } from '../../logic/tabletopReducer';
import { useDynamicControllerState } from '../../hooks/useDynamicControllerState';
import { CardHandDock } from './CardHandDock';
import { ControllerActionToolbar } from './ControllerActionToolbar';
import { TargetSelectionDialog } from './TargetSelectionDialog';
import { TableCardPreview } from './TableCardPreview';
import { TabletopSurface } from '../surface/TabletopSurface';
import { myAreaBounds } from '../../logic/myArea';
import { HandRequestsLayer } from '../requests/HandRequestsLayer';

interface TabletopControllerViewProps {
  state: TabletopGameState;
  dispatch: React.Dispatch<TabletopAction>;
  mySeat: number | null;
  /** Spectator: sees the table, changes nothing (no draw, roll, counters, moves). */
  readOnly?: boolean;
  onFlickCardToTable?: (cardId: string, targetHolderId: string) => void;
}

export const TabletopControllerView: React.FC<TabletopControllerViewProps> = ({
  state,
  dispatch,
  mySeat,
  readOnly = false,
  onFlickCardToTable,
}) => {
  const { t } = useTranslation();
  const [viewMode, setViewMode] = useState<'hand' | 'board' | 'area'>('hand');
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [pendingFlickCardId, setPendingFlickCardId] = useState<string | null>(null);

  const {
    myHandCards,
    myHolders,
    publicDecks,
    dropTargets,
    publicDice,
    myCounters,
    topDiscardCard,
  } = useDynamicControllerState(state.game, mySeat);
  const isSpectator = readOnly || mySeat === null;
  // Keyed by value: moving a piece must not re-centre the view.
  const areaKey = JSON.stringify(isSpectator ? null : myAreaBounds(state.game, mySeat));
  const myArea = useMemo(() => JSON.parse(areaKey) as ReturnType<typeof myAreaBounds>, [areaKey]);
  // #928: "My area" is always there for a seated player; without an area it says how to get one.
  const mode = viewMode === 'area' && isSpectator ? 'board' : viewMode;
  // Header line: the card's text, else its label; never an image URL (#926).
  const tableCardText =
    topDiscardCard?.frontContent.type === 'text'
      ? topDiscardCard.frontContent.value
      : topDiscardCard?.label;

  const handleCardFlick = (cardId: string) => {
    if (dropTargets.length === 0) {
      dispatch({
        type: 'MOVE_WIDGET',
        payload: { id: cardId, x: state.game.table.width / 2, y: state.game.table.height / 2 },
      });
    } else if (dropTargets.length === 1) {
      triggerPlay(cardId, dropTargets[0].id);
    } else {
      setPendingFlickCardId(cardId);
    }
  };

  const triggerPlay = (cardId: string, targetHolderId: string) => {
    if (onFlickCardToTable) {
      onFlickCardToTable(cardId, targetHolderId);
    } else {
      dispatch({ type: 'ANIMATE_CARD_TO_TABLE', payload: { cardId, targetHolderId } });
    }
    setSelectedCardId(null);
    setPendingFlickCardId(null);
  };

  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
        overflow: 'hidden',
        touchAction: 'manipulation',
      }}
    >
      {/* Top Header Status & Mode Switcher */}
      <Paper
        elevation={0}
        sx={{
          p: 1,
          px: 2,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderRadius: 0,
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Box display="flex" alignItems="center" gap={1}>
          <Chip
            size="small"
            color="primary"
            label={
              isSpectator
                ? t('games.tabletop.spectator', 'Zuschauer')
                : t('games.tabletop.playerN', 'Spieler {{n}}', { n: (mySeat ?? 0) + 1 })
            }
          />
          <HandRequestsLayer
            game={state.game}
            seat={mySeat}
            dispatch={dispatch}
            readOnly={isSpectator}
          />
          {tableCardText && (
            <Typography variant="caption" color="text.secondary" fontWeight={600}>
              {t('games.tabletop.table_card', { card: tableCardText })}
            </Typography>
          )}
        </Box>

        <ToggleButtonGroup
          size="small"
          value={mode}
          exclusive
          onChange={(_, next) => next && setViewMode(next)}
        >
          <ToggleButton value="hand">
            <PanToolIcon sx={{ mr: 0.5, fontSize: 18 }} /> {t('games.tabletop.view_hand', 'Hand')}
          </ToggleButton>
          <ToggleButton value="board">
            <MapIcon sx={{ mr: 0.5, fontSize: 18 }} /> {t('games.tabletop.view_board', 'Tisch')}
          </ToggleButton>
          {!isSpectator && (
            <ToggleButton value="area">
              <PersonPinIcon sx={{ mr: 0.5, fontSize: 18 }} /> {t('games.tabletop.view_my_area')}
            </ToggleButton>
          )}
        </ToggleButtonGroup>
      </Paper>

      {/* Main View Area */}
      <Box sx={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        {mode === 'area' && !myArea ? (
          <Typography color="text.secondary" sx={{ p: 3, textAlign: 'center' }}>
            {t('games.tabletop.playerAreas.noArea')}
          </Typography>
        ) : mode !== 'hand' ? (
          <TabletopSurface
            key={mode}
            state={state}
            dispatch={dispatch}
            readOnly={isSpectator}
            focus={mode === 'area' ? myArea : null}
            viewerSeat={isSpectator ? null : mySeat}
          />
        ) : (
          <Box
            sx={{
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              alignItems: 'center',
              p: 2,
              textAlign: 'center',
            }}
          >
            {topDiscardCard ? (
              <TableCardPreview card={topDiscardCard} />
            ) : (
              <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
                {t(
                  'games.tabletop.flick_hint',
                  'Wische eine Karte nach oben, um sie auf den TV zu werfen!',
                )}
              </Typography>
            )}

            <ControllerActionToolbar
              decks={isSpectator ? [] : publicDecks}
              dice={isSpectator ? [] : publicDice}
              counters={isSpectator ? [] : myCounters}
              onDrawCard={(deckId) => {
                // Always into this phone's own hand (#536: the first draw used to land in
                // whichever hand came first, later ones on the discard pile).
                const targetHolderId = myHolders[0]?.id;
                if (targetHolderId)
                  dispatch({ type: 'DRAW_CARD', payload: { deckId, targetHolderId } });
              }}
              onRollDice={(dieIds) => {
                for (const dieId of dieIds) dispatch({ type: 'ROLL_DIE', payload: { dieId } });
              }}
              onUpdateCounter={(counterId, delta) =>
                dispatch({ type: 'UPDATE_COUNTER', payload: { counterId, delta } })
              }
            />
          </Box>
        )}
      </Box>

      {/* Fixed Bottom Hand Dock */}
      <CardHandDock
        cards={myHandCards}
        selectedCardId={selectedCardId}
        onSelectCard={(id) => setSelectedCardId((prev) => (prev === id ? null : id))}
        onFlickCard={handleCardFlick}
        onPlaySelected={() => selectedCardId && handleCardFlick(selectedCardId)}
        onFlipCards={(ids) => dispatch({ type: 'FLIP_WIDGETS', payload: { ids } })}
      />

      <TargetSelectionDialog
        open={Boolean(pendingFlickCardId)}
        targets={dropTargets}
        onSelectTarget={(targetId) =>
          pendingFlickCardId && triggerPlay(pendingFlickCardId, targetId)
        }
        onClose={() => setPendingFlickCardId(null)}
      />
    </Box>
  );
};
