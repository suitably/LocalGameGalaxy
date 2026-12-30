import type { ReactElement } from 'react';
import type { TFunction } from 'i18next';
import GroupAddRoundedIcon from '@mui/icons-material/GroupAddRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import type { MenuItem } from '../../context/headerMenuItems';

type HeaderItem = MenuItem & { icon: ReactElement };
type Options = Pick<MenuItem, 'showAlways'>;

/** Who plays on this device. */
export const playersItem = (t: TFunction, action: () => void): HeaderItem => ({
  label: t('common.passAndPlay.players'),
  icon: <GroupRoundedIcon />,
  action,
  place: 'players',
});

/** Opens the party lobby with this game chosen. */
export const invitePlayersItem = (t: TFunction, action: () => void): HeaderItem => ({
  label: t('party.invite_players'),
  icon: <GroupAddRoundedIcon />,
  action,
  place: 'players',
});

/** The same game with the same players from the beginning; never the icon of `newGameItem` (#2378). */
export const restartItem = (label: string, action: () => void): HeaderItem => ({
  label,
  icon: <RestartAltRoundedIcon />,
  action,
  place: 'restart',
});

/** A new game in place of the running one. */
export const newGameItem = (label: string, action: () => void, options?: Options): HeaderItem => ({
  label,
  icon: <ReplayRoundedIcon />,
  action,
  place: 'restart',
  ...options,
});
