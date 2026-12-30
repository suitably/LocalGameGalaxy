import type { ReactElement } from 'react';
import type { TFunction } from 'i18next';
import InfoIcon from '@mui/icons-material/InfoRounded';
import type { MenuItem } from '../../context/headerMenuItems';

/** The header entry that opens a game's rules: one name and one icon in every game (#2361). */
export const howToPlayItem = (
  t: TFunction,
  action: () => void,
  options?: Pick<MenuItem, 'showAlways'>,
): MenuItem & { icon: ReactElement } => ({
  label: t('common.how_to_play'),
  icon: <InfoIcon />,
  action,
  ...options,
});
