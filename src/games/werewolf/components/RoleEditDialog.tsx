import React, { useId, useState } from 'react';
import {
  Box,
  Typography,
  Button,
  TextField,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Divider,
} from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import { useTranslation } from 'react-i18next';
import type { RoleDefinition, Ability, RoleAlignment } from '../logic/types';
import { roleLabel, withShownWords, withStoredWords } from '../logic/roleLabel';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { AbilityEditor } from './editor/AbilityEditor';
import { RoleIcon } from './RoleIcon';

interface RoleEditDialogProps {
  open: boolean;
  editingRole: RoleDefinition | null;
  defaultRoles: RoleDefinition[];
  roles: RoleDefinition[];
  onClose: () => void;
  onSave: (role: RoleDefinition) => void;
}

const EMPTY_ABILITY: Ability = {
  type: 'KILL',
  timing: 'EVERY_NIGHT',
  targetCount: 1,
};

export const RoleEditDialog: React.FC<RoleEditDialogProps> = ({
  open,
  editingRole,
  defaultRoles,
  roles,
  onClose,
  onSave,
}) => {
  const { t } = useTranslation();
  const inheritsLabelId = useId();
  const alignmentLabelId = useId();
  /** The role as the form showed it when it opened. */
  const [initialRole, setInitialRole] = useState(
    () => editingRole && withShownWords(editingRole, t),
  );
  const [currentRole, setCurrentRole] = useState(initialRole);
  const [discarding, setDiscarding] = useState(false);

  const [prevEditingRole, setPrevEditingRole] = useState(editingRole);
  if (editingRole !== prevEditingRole) {
    const shown = editingRole && withShownWords(editingRole, t);
    setPrevEditingRole(editingRole);
    setInitialRole(shown);
    setCurrentRole(shown);
  }

  if (!currentRole) return null;

  const handleAddAbility = () => {
    setCurrentRole((prev) =>
      prev
        ? {
            ...prev,
            abilities: [...prev.abilities, { ...EMPTY_ABILITY }],
          }
        : null,
    );
  };

  const handleRemoveAbility = (index: number) => {
    setCurrentRole((prev) =>
      prev
        ? {
            ...prev,
            abilities: prev.abilities.filter((_, idx) => idx !== index),
          }
        : null,
    );
  };

  const handleUpdateAbility = (index: number, updates: Partial<Ability>) => {
    setCurrentRole((prev) => {
      if (!prev) return null;
      const updated = [...prev.abilities];
      updated[index] = { ...updated[index], ...updates };
      if (updates.type) {
        // A limit belongs to its ability: start with the one the built-in role has for the new type
        const builtIn = defaultRoles.find((r) => r.id === prev.id);
        updated[index].usesPerGame = builtIn?.abilities.find(
          (a) => a.type === updates.type,
        )?.usesPerGame;
      }
      return { ...prev, abilities: updated };
    });
  };

  const handleSave = () => {
    if (currentRole) {
      onSave(withStoredWords(currentRole, t));
    }
  };

  const dirty = JSON.stringify(currentRole) !== JSON.stringify(initialRole);
  const close = () => (dirty ? setDiscarding(true) : onClose());

  return (
    <Dialog open={open} onClose={close} maxWidth="sm" fullWidth>
      <DialogTitle>
        {currentRole.name
          ? t('games.werewolf.ui.editor.edit_role')
          : t('games.werewolf.ui.editor.new_role')}
      </DialogTitle>
      <DialogContent>
        <Box display="flex" flexDirection="column" gap={2} mt={1}>
          <TextField
            label={t('games.werewolf.ui.editor.role_name')}
            value={currentRole.name || ''}
            onChange={(e) =>
              setCurrentRole((prev) => (prev ? { ...prev, name: e.target.value } : null))
            }
            fullWidth
          />
          <FormControl fullWidth>
            <InputLabel id={inheritsLabelId}>
              {t('games.werewolf.ui.editor.inherits_from')}
            </InputLabel>
            <Select
              labelId={inheritsLabelId}
              value={currentRole.inheritsFrom || ''}
              label={t('games.werewolf.ui.editor.inherits_from')}
              onChange={(e) =>
                setCurrentRole((prev) =>
                  prev ? { ...prev, inheritsFrom: e.target.value || undefined } : null,
                )
              }
            >
              <MenuItem value="">
                <em>{t('games.werewolf.ui.editor.inherits_from_none')}</em>
              </MenuItem>
              {roles
                .filter((r) => r.id !== currentRole.id)
                .map((r) => (
                  <MenuItem key={r.id} value={r.id}>
                    <RoleIcon icon={r.icon} fontSize="1.1rem" /> {roleLabel(r.id, roles, t).name}
                  </MenuItem>
                ))}
            </Select>
          </FormControl>
          <TextField
            label={t('games.werewolf.ui.editor.description')}
            value={currentRole.description || ''}
            onChange={(e) =>
              setCurrentRole((prev) => (prev ? { ...prev, description: e.target.value } : null))
            }
            multiline
            rows={2}
            fullWidth
          />
          <TextField
            label={t('games.werewolf.ui.editor.narrator_text')}
            value={currentRole.narratorText || ''}
            onChange={(e) =>
              setCurrentRole((prev) => (prev ? { ...prev, narratorText: e.target.value } : null))
            }
            multiline
            rows={2}
            fullWidth
            helperText={t('games.werewolf.ui.editor.narrator_text_hint')}
          />
          <FormControl fullWidth>
            <InputLabel id={alignmentLabelId}>{t('games.werewolf.ui.editor.alignment')}</InputLabel>
            <Select
              labelId={alignmentLabelId}
              value={currentRole.alignment || 'VILLAGER'}
              label={t('games.werewolf.ui.editor.alignment')}
              onChange={(e) =>
                setCurrentRole((prev) =>
                  prev ? { ...prev, alignment: e.target.value as RoleAlignment } : null,
                )
              }
            >
              <MenuItem value="VILLAGER">
                {t('games.werewolf.ui.editor.alignments.villager')}
              </MenuItem>
              <MenuItem value="WEREWOLF">
                {t('games.werewolf.ui.editor.alignments.werewolf')}
              </MenuItem>
              <MenuItem value="NEUTRAL">
                {t('games.werewolf.ui.editor.alignments.neutral')}
              </MenuItem>
            </Select>
          </FormControl>

          <Divider sx={{ my: 1 }} />

          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="subtitle1">{t('games.werewolf.ui.editor.abilities')}</Typography>
            <Button size="small" startIcon={<AddIcon />} onClick={handleAddAbility}>
              {t('games.werewolf.ui.editor.add_ability')}
            </Button>
          </Box>

          {currentRole.abilities.map((ability, idx) => (
            <AbilityEditor
              key={idx}
              ability={ability}
              index={idx}
              onChange={(updates) => handleUpdateAbility(idx, updates)}
              onRemove={() => handleRemoveAbility(idx)}
            />
          ))}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{t('common.cancel')}</Button>
        <Button onClick={handleSave} variant="contained" color="primary">
          {t('common.save')}
        </Button>
      </DialogActions>
      <ConfirmDialog
        open={discarding}
        title={t('games.werewolf.ui.editor.discard_role')}
        message={t('games.werewolf.ui.editor.discard_role_confirm')}
        confirmText={t('games.werewolf.ui.editor.discard_role_action')}
        confirmColor="warning"
        onConfirm={() => {
          setDiscarding(false);
          onClose();
        }}
        onCancel={() => setDiscarding(false)}
      />
    </Dialog>
  );
};
