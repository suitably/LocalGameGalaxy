import React from 'react';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { useTranslation } from 'react-i18next';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  Typography,
} from '@mui/material';
import { DragDropContext, Droppable, type DropResult } from '@hello-pangea/dnd';
import { useSingerTarget, type SingerTarget } from '../hooks/useSingerTarget';
import { ActiveParticipantRow, AvailableProfileRow, type MicNames } from './QueueParticipantRows';
import {
  BOT_PROFILE_ID,
  isParticipating,
  type ParticipantEntry,
  type ParticipantProfile,
} from './queueParticipantTypes';

interface QueueParticipantDialogProps {
  open: boolean;
  onClose: () => void;
  /** The song whose singers are managed; the dialog renders nothing without one. */
  target: SingerTarget | null;
}

const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Box sx={{ p: 2, bgcolor: 'background.default' }}>
    <Typography variant="overline" color="text.secondary">
      {children}
    </Typography>
  </Box>
);

const SingerDialogContent: React.FC<{
  open: boolean;
  onClose: () => void;
  target: SingerTarget;
}> = ({ open, onClose, target }) => {
  const { t } = useTranslation();
  const { participants, selectable, toggle, reorder } = useSingerTarget(target, true);

  const botProfile: ParticipantProfile = {
    id: BOT_PROFILE_ID,
    name: t('melodiq.participant_bot'),
    hue: 330,
    isRemote: false,
  };
  const nonParticipatingProfiles = [botProfile, ...selectable].filter(
    (p) => !isParticipating(participants, p),
  );

  const handleDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    if (result.destination.index === result.source.index) return;
    reorder(result.source.index, result.destination.index);
  };

  const handleToggle = (deviceId: string, profile: ParticipantEntry | ParticipantProfile) =>
    toggle(deviceId, profile);

  const readMics = (): MicNames => ({
    slots: storage.getJson<string[]>(STORAGE_KEYS.MELODIQ_MIC_SLOTS, []),
    names: storage.getJson<Record<string, string>>(STORAGE_KEYS.MELODIQ_MIC_NAMES, {}),
    originalNames: storage.getJson<Record<string, string>>(
      STORAGE_KEYS.MELODIQ_MIC_ORIGINAL_NAMES,
      {},
    ),
  });

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t('melodiq.singers_manage')}</DialogTitle>
      <DialogContent dividers sx={{ p: 0 }}>
        <SectionLabel>{t('melodiq.singers_active')}</SectionLabel>
        <DragDropContext onDragEnd={handleDragEnd}>
          <Droppable droppableId="participants-list">
            {(provided) => {
              const mics = readMics();
              return (
                <List {...provided.droppableProps} ref={provided.innerRef} sx={{ pt: 0 }}>
                  {participants.map((p, index) => (
                    <ActiveParticipantRow
                      key={p.profileId || p.deviceId || `temp-${index}`}
                      participant={p}
                      participants={participants}
                      index={index}
                      mics={mics}
                      onToggle={handleToggle}
                    />
                  ))}
                  {provided.placeholder}
                </List>
              );
            }}
          </Droppable>
        </DragDropContext>

        {nonParticipatingProfiles.length > 0 && (
          <>
            <SectionLabel>{t('melodiq.participants_available')}</SectionLabel>
            <List sx={{ pt: 0 }}>
              {nonParticipatingProfiles.map((profile) => (
                <AvailableProfileRow key={profile.id} profile={profile} onToggle={handleToggle} />
              ))}
            </List>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogActions>
    </Dialog>
  );
};

export const QueueParticipantDialog: React.FC<QueueParticipantDialogProps> = ({
  open,
  onClose,
  target,
}) => (target ? <SingerDialogContent open={open} onClose={onClose} target={target} /> : null);
