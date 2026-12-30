import React from 'react';
import { Box, Checkbox, FormControlLabel, Grid, IconButton, Typography } from '@mui/material';
import InfoIcon from '@mui/icons-material/InfoRounded';
import { useTranslation } from 'react-i18next';
import type { Role, RoleDefinition } from '../../logic/types';
import { DEFAULT_ROLES } from '../../logic/defaultRoles';
import { roleLabel } from '../../logic/roleLabel';
import { RoleIcon } from '../RoleIcon';

// Derived from DEFAULT_ROLES to avoid duplication, but exclude base WEREWOLF
const SPECIAL_ROLES = DEFAULT_ROLES.filter((r) => r.id !== 'WEREWOLF').map((r) => r.id as Role);

interface RoleEntry {
  def: RoleDefinition;
  name: string;
}

interface RoleSelectionGridProps {
  customRoles: RoleDefinition[];
  enabledRoles: Role[];
  onToggle: (role: Role) => void;
  onShowInfo: (role: RoleDefinition) => void;
  /** Offer only these roles (room games). */
  only?: Role[];
}

export const RoleSelectionGrid: React.FC<RoleSelectionGridProps> = ({
  customRoles,
  enabledRoles,
  onToggle,
  onShowInfo,
  only,
}) => {
  const { t } = useTranslation();

  // Built-in roles first (a custom override wins), then pure custom roles.
  const builtIn: RoleEntry[] = [];
  for (const id of SPECIAL_ROLES) {
    const customDef = customRoles.find((r) => r.id === id);
    const def = customDef || DEFAULT_ROLES.find((r) => r.id === id);
    if (def) builtIn.push({ def, name: roleLabel(id, customRoles, t).name });
  }
  const custom: RoleEntry[] = customRoles
    .filter((role) => !DEFAULT_ROLES.some((r) => r.id === role.id))
    .map((def) => ({ def, name: def.name }));
  const all = [...builtIn, ...custom];
  const entries = only ? all.filter((e) => only.includes(e.def.id)) : all;

  return (
    <Grid container spacing={1}>
      {entries.map(({ def, name }, index) => (
        <Grid
          size={{ xs: 12, sm: 6 }}
          key={`${def.id}-${index}`}
          sx={{ display: 'flex', alignItems: 'center' }}
        >
          <FormControlLabel
            sx={{ flex: 1, minWidth: 0, mr: 0 }}
            control={
              <Checkbox checked={enabledRoles.includes(def.id)} onChange={() => onToggle(def.id)} />
            }
            label={
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <RoleIcon icon={def.icon} fontSize="1.1rem" />
                <Typography variant="body2" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  {name}
                </Typography>
              </Box>
            }
          />
          {/* Next to the label, not in it: a tap on it must not switch the role. */}
          <IconButton
            aria-label={`${t('games.werewolf.ui.role_info')}: ${name}`}
            onClick={() => onShowInfo(def)}
            sx={{ color: 'text.secondary' }}
          >
            <InfoIcon fontSize="small" />
          </IconButton>
        </Grid>
      ))}
    </Grid>
  );
};
