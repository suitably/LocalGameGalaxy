import React, { useState } from 'react';
import {
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import { useTranslation } from 'react-i18next';
import { DialogTitleBar } from '../../components/common/DialogTitleBar';

interface EditableSessionPlayer {
  id: string;
  name: string;
}

export interface EditSessionDialogProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  initialName?: string;
  nameLabel?: string;
  players: EditableSessionPlayer[];
  isHost?: boolean;
  /** `players`: only those whose name was changed in the dialog. */
  onSave: (payload: { name?: string; players: EditableSessionPlayer[] }) => Promise<void>;
  extraContent?: React.ReactNode;
}

export const EditSessionDialog: React.FC<EditSessionDialogProps> = ({
  open,
  onClose,
  title,
  initialName = '',
  nameLabel,
  players: initialPlayers,
  isHost = true,
  onSave,
  extraContent,
}) => {
  const { t } = useTranslation();
  const [name, setName] = useState(initialName);
  const [players, setPlayers] = useState<EditableSessionPlayer[]>(initialPlayers);
  // Names when the dialog opened: only what was edited since is saved.
  const [openedWith, setOpenedWith] = useState<EditableSessionPlayer[]>(initialPlayers);
  const [saving, setSaving] = useState(false);

  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setName(initialName);
      setPlayers(initialPlayers);
      setOpenedWith(initialPlayers);
    }
  }

  const handlePlayerNameChange = (id: string, newName: string) => {
    setPlayers((prev) => prev.map((p) => (p.id === id ? { ...p, name: newName } : p)));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        name: name.trim() || undefined,
        players: players.filter((p, i) => p.name !== openedWith[i]?.name),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitleBar title={title || t('common.editSession')} onClose={onClose} />

      <DialogContent dividers>
        <Stack spacing={2.5}>
          {isHost && (
            <TextField
              label={nameLabel || t('common.title')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              fullWidth
              size="small"
            />
          )}

          {extraContent}

          <Typography variant="subtitle2" fontWeight={700} color="text.secondary">
            {t('common.playerNames')}
          </Typography>

          <Stack spacing={1.5}>
            {players.map((p, idx) => (
              <TextField
                key={p.id}
                label={`${t('common.player')} ${idx + 1}`}
                value={p.name}
                onChange={(e) => handlePlayerNameChange(p.id, e.target.value)}
                size="small"
                fullWidth
                disabled={!isHost}
              />
            ))}
          </Stack>
        </Stack>
      </DialogContent>

      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onClose} color="inherit">
          {t('common.cancel')}
        </Button>
        <Button
          onClick={handleSave}
          variant="contained"
          color="primary"
          startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <SaveRoundedIcon />}
          disabled={saving}
          sx={{ fontWeight: 700 }}
        >
          {t('common.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
