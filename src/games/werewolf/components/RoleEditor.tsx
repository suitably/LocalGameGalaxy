import React, { useState } from 'react';
import {
  Box,
  Typography,
  Button,
  Paper,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Chip,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Tooltip,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/DeleteRounded';
import EditIcon from '@mui/icons-material/EditRounded';
import AddIcon from '@mui/icons-material/AddRounded';
import CloseIcon from '@mui/icons-material/CloseRounded';
import ExpandMoreIcon from '@mui/icons-material/ExpandMoreRounded';
import RestartAltIcon from '@mui/icons-material/RestartAltRounded';
import { useTranslation } from 'react-i18next';
import { generateUUID } from '../../../lib/uuid';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { isModifiedRole, listEditableRoles, withSavedRole } from '../logic/roleEdits';
import type { RoleDefinition } from '../logic/types';
import { RoleEditDialog } from './RoleEditDialog';
import { RoleIcon } from './RoleIcon';

interface RoleEditorProps {
  customRoles: RoleDefinition[];
  defaultRoles?: RoleDefinition[];
  /** Called with every change: a saved, deleted or reset role takes effect at once. */
  onSaveRoles: (roles: RoleDefinition[]) => void;
  onClose: () => void;
}

export const RoleEditor: React.FC<RoleEditorProps> = ({
  customRoles,
  defaultRoles = [],
  onSaveRoles,
  onClose,
}) => {
  const { t } = useTranslation();
  const roles = listEditableRoles(defaultRoles, customRoles);
  const [editingRole, setEditingRole] = useState<RoleDefinition | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  /** The custom role to delete or the built-in role to reset, once confirmed. */
  const [removingRole, setRemovingRole] = useState<RoleDefinition | null>(null);

  const handleAddRole = () => {
    setEditingRole({
      id: generateUUID(),
      name: '',
      description: '',
      icon: 'CUSTOM',
      alignment: 'VILLAGER',
      abilities: [],
      isCustom: true,
    });
    setIsDialogOpen(true);
  };

  const handleEditRole = (role: RoleDefinition) => {
    setEditingRole({ ...role });
    setIsDialogOpen(true);
  };

  const handleSaveRole = (updatedRole: RoleDefinition) => {
    onSaveRoles(withSavedRole(defaultRoles, customRoles, updatedRole));
    setIsDialogOpen(false);
    setEditingRole(null);
  };

  const handleRemoveRole = () => {
    onSaveRoles(customRoles.filter((r) => r.id !== removingRole?.id));
    setRemovingRole(null);
  };

  const displayNameOf = (role: RoleDefinition) =>
    role.isCustom ? role.name : t(`games.werewolf.roles.${role.id}`, role.name);

  const customRolesList = roles.filter((r) => r.isCustom);
  const standardRolesList = roles.filter((r) => !r.isCustom);

  const renderRoleItem = (role: RoleDefinition) => {
    const isDefaultId = !role.isCustom;
    const isModified = isModifiedRole(role, defaultRoles);

    const displayName = displayNameOf(role);
    const displayDescription = isDefaultId
      ? t(`games.werewolf.role_descriptions.${role.id}`, role.description)
      : role.description;
    const editLabel = `${t('games.werewolf.ui.editor.edit_role')}: ${displayName}`;
    const removeAction = isDefaultId ? t('common.reset') : t('common.delete');
    const removeLabel = `${removeAction}: ${displayName}`;

    return (
      <ListItem key={role.id} divider sx={{ alignItems: 'flex-start', gap: 1 }}>
        <ListItemText
          sx={{ flex: '1 1 auto', minWidth: 0 }}
          primary={
            <Box display="flex" alignItems="center" gap={1}>
              <Typography>
                <RoleIcon icon={role.icon} /> {displayName}
              </Typography>
              {isModified && (
                <Chip
                  label={t('common.modified')}
                  size="small"
                  color="primary"
                  variant="outlined"
                />
              )}
            </Box>
          }
          secondary={displayDescription}
        />
        <Box display="flex" flexShrink={0} alignItems="center" gap={0.5}>
          <Tooltip title={editLabel}>
            <IconButton edge="end" onClick={() => handleEditRole(role)} aria-label={editLabel}>
              <EditIcon />
            </IconButton>
          </Tooltip>
          {(!isDefaultId || isModified) && (
            <Tooltip title={removeLabel}>
              <IconButton
                edge="end"
                onClick={() => setRemovingRole(role)}
                color={isDefaultId ? 'default' : 'error'}
                aria-label={removeLabel}
              >
                {isDefaultId ? <RestartAltIcon /> : <DeleteIcon />}
              </IconButton>
            </Tooltip>
          )}
        </Box>
      </ListItem>
    );
  };

  return (
    <Box p={2}>
      {/* Dialog title bar: close X (every change is already stored), title, add role */}
      <Box display="flex" alignItems="center" gap={1} mb={2}>
        <IconButton edge="start" onClick={onClose} aria-label={t('common.close')}>
          <CloseIcon />
        </IconButton>
        <Typography variant="h5" component="h2" sx={{ flexGrow: 1 }}>
          {t('games.werewolf.ui.editor.title')}
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={handleAddRole}>
          {t('games.werewolf.ui.editor.add_role')}
        </Button>
      </Box>

      <Box display="flex" flexDirection="column" gap={2}>
        {customRolesList.length > 0 && (
          <Paper variant="outlined" sx={{ mb: 2 }}>
            <Typography variant="h6" sx={{ p: 2, pb: 0 }}>
              {t('games.werewolf.ui.editor.custom_roles')}
            </Typography>
            <List sx={{ width: '100%' }}>{customRolesList.map(renderRoleItem)}</List>
          </Paper>
        )}

        <Accordion defaultExpanded={false} variant="outlined" disableGutters>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            <Typography variant="h6">
              {t('games.werewolf.ui.editor.standard_roles')} ({standardRolesList.length})
            </Typography>
          </AccordionSummary>
          <AccordionDetails sx={{ p: 0 }}>
            <List sx={{ width: '100%' }}>{standardRolesList.map(renderRoleItem)}</List>
          </AccordionDetails>
        </Accordion>
      </Box>

      <RoleEditDialog
        open={isDialogOpen}
        editingRole={editingRole}
        defaultRoles={defaultRoles}
        roles={roles}
        onClose={() => setIsDialogOpen(false)}
        onSave={handleSaveRole}
      />

      {removingRole && (
        <ConfirmDialog
          open
          title={t(`games.werewolf.ui.editor.${removingRole.isCustom ? 'delete' : 'reset'}_role`)}
          message={t(
            `games.werewolf.ui.editor.${removingRole.isCustom ? 'delete' : 'reset'}_role_confirm`,
            { name: displayNameOf(removingRole) },
          )}
          confirmText={removingRole.isCustom ? t('common.delete') : t('common.reset')}
          confirmColor="error"
          onConfirm={handleRemoveRole}
          onCancel={() => setRemovingRole(null)}
        />
      )}
    </Box>
  );
};
