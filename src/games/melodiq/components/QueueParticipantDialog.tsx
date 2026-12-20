import React from 'react';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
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
import type { SongParticipantsApi } from '../hooks/useSongParticipants';
import type { SongTarget } from '../logic/songParticipants';
import { ActiveParticipantRow, AvailableProfileRow, type MicNames } from './QueueParticipantRows';
import { singersWithoutMic } from '../gameplay/logic/sessionRoster';
import { BOT_HUE } from '../logic/botProfile';
import {
  BOT_PROFILE_ID,
  isParticipating,
  type ParticipantEntry,
  type ParticipantProfile,
} from './queueParticipantTypes';

interface QueueParticipantDialogProps {
  open: boolean;
  onClose: () => void;
  /** The song whose singers are edited: the playing song or a queue entry; null = closed. */
  target: SongTarget | null;
  /** Reads and changes the singers; the same for every song (`useSongParticipants`). */
  songParticipants: SongParticipantsApi;
}

const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Box sx={{ p: 2, bgcolor: 'background.default' }}>
    <Typography variant="overline" color="text.secondary">
      {children}
    </Typography>
  </Box>
);

/** The one dialog for who sings a song: the playing song and queue entries alike. */
export const QueueParticipantDialog: React.FC<QueueParticipantDialogProps> = ({
  open,
  onClose,
  target,
  songParticipants,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { participantsOf, toggleSongParticipant, reorderSongParticipant, selectableProfiles } =
    songParticipants;
  const participants: ParticipantEntry[] | undefined = target ? participantsOf(target) : undefined;

  // Explicitly add the bot so it can be toggled
  const botProfile: ParticipantProfile = {
    id: BOT_PROFILE_ID,
    name: t('melodiq.participant_bot'),
    hue: BOT_HUE,
    isRemote: false,
  };
  const allProfiles = [botProfile, ...selectableProfiles];

  // Closed, or the queue entry is gone (played or removed)
  if (!target || !participants) return null;
  const nonParticipatingProfiles = allProfiles.filter((p) => !isParticipating(participants, p));

  const handleDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    if (result.destination.index === result.source.index) return;
    reorderSongParticipant(target, result.source.index, result.destination.index);
  };

  const handleToggle = (deviceId: string, profile: ParticipantEntry | ParticipantProfile) => {
    toggleSongParticipant(target, deviceId, profile);
  };

  const readMics = (): MicNames => ({
    slots: storage.getJson<string[]>(STORAGE_KEYS.MELODIQ_MIC_SLOTS, []),
    names: storage.getJson<Record<string, string>>(STORAGE_KEYS.MELODIQ_MIC_NAMES, {}),
    originalNames: storage.getJson<Record<string, string>>(
      STORAGE_KEYS.MELODIQ_MIC_ORIGINAL_NAMES,
      {},
    ),
  });

  const micMissing = singersWithoutMic(participants, readMics().slots).length > 0;

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t('melodiq.manage_participants')}</DialogTitle>
      <DialogContent dividers sx={{ p: 0 }}>
        {micMissing && (
          <Alert
            severity="warning"
            sx={{ borderRadius: 0 }}
            action={
              <Button color="inherit" size="small" onClick={() => navigate('/settings')}>
                {t('melodiq.participant_open_settings')}
              </Button>
            }
          >
            {t('melodiq.participant_mic_off_summary')}
          </Alert>
        )}
        <SectionLabel>{t('melodiq.participants_active')}</SectionLabel>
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
