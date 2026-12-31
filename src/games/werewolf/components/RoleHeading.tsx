import React from 'react';
import { Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { RoleHeroIcon } from './RoleIcon';

interface RoleHeadingProps {
  /** Built-in role id. */
  role: string;
}

/**
 * Icon and name of a role above its night view, for views without `PlayerSelectionView`, which
 * shows the same two in the same look: a turn keeps its heading from step to step (DESIGN.md §7).
 */
export const RoleHeading: React.FC<RoleHeadingProps> = ({ role }) => {
  const { t } = useTranslation();
  return (
    <>
      <RoleHeroIcon role={role} spaceBelow />
      <Typography variant="h4" gutterBottom>
        {t(`games.werewolf.roles.${role}`)}
      </Typography>
    </>
  );
};
