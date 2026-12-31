import React, { useState } from 'react';
import {
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  FormGroup,
  FormControlLabel,
  Checkbox,
  Stack,
  Box,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { TabletopGameDefinition } from '../../logic/types';
import type { TabletopPlayMode } from '../../../../lib/catalog/tableCatalog';

interface EditGameDialogProps {
  open: boolean;
  game: TabletopGameDefinition | null;
  /** Why the last save failed; the dialog stays open with what was entered. */
  error?: string | null;
  onClose: () => void;
  /** Closes the dialog (`open`) itself once the game is stored. */
  onSave: (updated: TabletopGameDefinition) => Promise<void>;
}

export const EditGameDialog: React.FC<EditGameDialogProps> = ({
  open,
  game,
  error,
  onClose,
  onSave,
}) => {
  const { t } = useTranslation();
  const [name, setName] = useState(game?.name || '');
  const [description, setDescription] = useState(game?.description || '');
  const [author, setAuthor] = useState(game?.author || '');
  const [minPlayers, setMinPlayers] = useState(game?.minPlayers || 1);
  const [maxPlayers, setMaxPlayers] = useState(game?.maxPlayers || 4);
  const [modes, setModes] = useState<TabletopPlayMode[]>(
    game?.supportedModes || ['party_multi_device', 'local_pass_and_play'],
  );
  const [saving, setSaving] = useState(false);

  const [prevGame, setPrevGame] = useState(game);
  if (game !== prevGame) {
    setPrevGame(game);
    if (game) {
      setName(game.name);
      setDescription(game.description || '');
      setAuthor(game.author || '');
      setMinPlayers(game.minPlayers);
      setMaxPlayers(game.maxPlayers);
      setModes(game.supportedModes || ['party_multi_device', 'local_pass_and_play']);
    }
  }

  const toggleMode = (mode: TabletopPlayMode) => {
    if (modes.includes(mode)) {
      if (modes.length > 1) {
        setModes(modes.filter((m) => m !== mode));
      }
    } else {
      setModes([...modes, mode]);
    }
  };

  const handleSave = async () => {
    if (!game || !name.trim()) return;
    setSaving(true);
    try {
      await onSave({
        ...game,
        name: name.trim(),
        description: description.trim(),
        author: author.trim(),
        minPlayers: Math.max(1, minPlayers),
        maxPlayers: Math.max(minPlayers, maxPlayers),
        supportedModes: modes,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t('games.tabletop.edit_title')}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5} sx={{ mt: 1 }}>
          <TextField
            label={t('games.tabletop.game_name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            fullWidth
            required
          />
          <TextField
            label={t('games.tabletop.game_description')}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            fullWidth
            multiline
            rows={2}
          />
          <TextField
            label={t('games.tabletop.author')}
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            fullWidth
          />
          <Box display="flex" gap={2}>
            <TextField
              label={t('games.tabletop.min_players')}
              type="number"
              value={minPlayers}
              onChange={(e) => setMinPlayers(Number(e.target.value))}
              fullWidth
            />
            <TextField
              label={t('games.tabletop.max_players')}
              type="number"
              value={maxPlayers}
              onChange={(e) => setMaxPlayers(Number(e.target.value))}
              fullWidth
            />
          </Box>
          <FormGroup>
            <FormControlLabel
              control={
                <Checkbox
                  checked={modes.includes('party_multi_device')}
                  onChange={() => toggleMode('party_multi_device')}
                />
              }
              label={t('games.tabletop.mode_party')}
            />
            <FormControlLabel
              control={
                <Checkbox
                  checked={modes.includes('local_pass_and_play')}
                  onChange={() => toggleMode('local_pass_and_play')}
                />
              }
              label={t('games.tabletop.mode_local')}
            />
            <FormControlLabel
              control={
                <Checkbox checked={modes.includes('solo')} onChange={() => toggleMode('solo')} />
              }
              label={t('games.tabletop.mode_solo')}
            />
          </FormGroup>
        </Stack>
      </DialogContent>
      {/* outside the scrolling part, so it is seen from the lower fields too */}
      {error && (
        <Alert severity="error" square>
          {error}
        </Alert>
      )}
      <DialogActions>
        <Button onClick={onClose} color="inherit">
          {t('common.cancel')}
        </Button>
        <Button onClick={handleSave} variant="contained" disabled={saving || !name.trim()}>
          {t('common.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
