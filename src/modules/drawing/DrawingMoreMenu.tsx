import React from 'react';
import { Divider, ListItemIcon, ListItemText, Menu, MenuItem } from '@mui/material';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CollectionsBookmarkRoundedIcon from '@mui/icons-material/CollectionsBookmarkRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import RedoRoundedIcon from '@mui/icons-material/RedoRounded';
import StylusRoundedIcon from '@mui/icons-material/DrawRounded';
import { useTranslation } from 'react-i18next';
import type { DrawingToolState } from './drawingTools';
import { MORE_TOOLS, type DrawingIcon } from './moreTools';
import type { DrawingToolActions } from './useDrawingTools';

interface DrawingMoreMenuProps {
  anchorEl: HTMLElement | null;
  onClose: () => void;
  state: DrawingToolState;
  actions: DrawingToolActions;
}

export const DrawingMoreMenu: React.FC<DrawingMoreMenuProps> = ({
  anchorEl,
  onClose,
  state,
  actions,
}) => {
  const { t } = useTranslation();
  const item = (label: string, ItemIcon: DrawingIcon, run: () => void, checked?: boolean) => (
    <MenuItem
      key={label}
      selected={checked}
      {...(checked != null && { role: 'menuitemcheckbox', 'aria-checked': checked })}
      onClick={() => {
        run();
        onClose();
      }}
      sx={{ minHeight: 48 }}
    >
      <ListItemIcon>
        <ItemIcon />
      </ListItemIcon>
      <ListItemText>{label}</ListItemText>
      {checked && <CheckRoundedIcon sx={{ ml: 2 }} />}
    </MenuItem>
  );

  return (
    <Menu anchorEl={anchorEl} open={anchorEl != null} onClose={onClose}>
      {MORE_TOOLS.map(({ tool, Icon: ToolIcon }) =>
        item(
          t(`drawing.tools.${tool}`),
          ToolIcon,
          () => actions.setTool(tool),
          state.tool === tool,
        ),
      )}
      <Divider />
      {item(t('drawing.redo'), RedoRoundedIcon, actions.redo)}
      {item(t('drawing.library'), CollectionsBookmarkRoundedIcon, actions.openLibrary)}
      {item(
        t('drawing.keepTool'),
        LockRoundedIcon,
        () => actions.setLocked(!state.locked),
        state.locked,
      )}
      {state.penDetected &&
        item(
          t('drawing.stylusOnly'),
          StylusRoundedIcon,
          () => actions.setPenMode(!state.penMode),
          state.penMode,
        )}
    </Menu>
  );
};
