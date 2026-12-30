import React from 'react';
import { Box, Chip, Stack, useTheme } from '@mui/material';
import PhoneIphoneIcon from '@mui/icons-material/PhoneIphoneRounded';
import { useTranslation } from 'react-i18next';
import { AreaSymbol } from '../../components/brand/AreaSymbol';
import type { AreaDefinition, AreaId } from '../../lib/areas';
import { onHover } from '../../lib/hover';
import { transitionOf } from '../../lib/motion';

export type AreaFilter = AreaId | 'all';

interface HubAreaFilterProps {
  areas: AreaDefinition[];
  selected: AreaFilter;
  onSelect: (area: AreaFilter) => void;
  /** Show only games everyone plays on their own phone (party room). */
  ownDevices: boolean;
  onToggleOwnDevices: () => void;
  /** The row scrolls sideways when the pills do not fit. */
  rowRef: React.Ref<HTMLDivElement>;
}

/** Area labels as filter pills (DESIGN.md §8.2): coloured symbol, filled in the area colour when selected. */
export const HubAreaFilter: React.FC<HubAreaFilterProps> = ({
  areas,
  selected,
  onSelect,
  ownDevices,
  onToggleOwnDevices,
  rowRef,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const ink = theme.palette.piece.contrastText;

  const pill = (
    key: string,
    label: string,
    fill: string,
    icon: React.ReactNode,
    isSelected: boolean,
    onClick: () => void,
  ) => {
    return (
      <Chip
        key={key}
        clickable
        onClick={onClick}
        aria-pressed={isSelected}
        label={
          <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
            {icon}
            {label}
          </Box>
        }
        sx={{
          fontWeight: 700,
          fontSize: { xs: '0.875rem', sm: '0.95rem' },
          height: 40,
          px: 0.5,
          borderRadius: 999,
          border: 1,
          borderColor: isSelected ? fill : 'divider',
          bgcolor: isSelected ? fill : 'transparent',
          color: isSelected ? ink : 'text.primary',
          transition: transitionOf(['background-color', 'border-color']),
          ...onHover(
            { bgcolor: isSelected ? fill : 'action.hover' },
            { bgcolor: isSelected ? fill : 'transparent' },
          ),
        }}
      />
    );
  };

  return (
    <Stack
      ref={rowRef}
      direction="row"
      spacing={1}
      sx={{
        mb: 3,
        overflowX: 'auto',
        pb: 1,
        justifyContent: 'safe center',
        px: { xs: 1, sm: 0 },
        scrollbarWidth: 'none',
        '&::-webkit-scrollbar': { display: 'none' },
      }}
    >
      {pill(
        'all',
        t('hub.categories.all'),
        theme.palette.primary.main,
        null,
        selected === 'all',
        () => onSelect('all'),
      )}
      {areas.map((area) => {
        const fill = theme.palette.piece[area.color];
        const isSelected = selected === area.id;
        return pill(
          area.id,
          t(area.labelKey),
          fill,
          <AreaSymbol
            area={area.id}
            color={isSelected ? ink : fill}
            cut={isSelected ? fill : theme.palette.background.default}
          />,
          isSelected,
          () => onSelect(area.id),
        );
      })}
      {/* Last: it narrows the areas instead of being one (#1378). */}
      {pill(
        'own-devices',
        t('hub.filter.own_devices'),
        theme.palette.primary.main,
        <PhoneIphoneIcon sx={{ fontSize: 18 }} />,
        ownDevices,
        onToggleOwnDevices,
      )}
    </Stack>
  );
};
