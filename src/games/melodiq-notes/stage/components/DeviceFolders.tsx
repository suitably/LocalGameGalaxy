import { IconButton, List, ListItem, ListItemIcon, ListItemText } from '@mui/material';
import DeleteIcon from '@mui/icons-material/DeleteRounded';
import FolderIcon from '@mui/icons-material/FolderRounded';
import { useTranslation } from 'react-i18next';
import type { DeviceFolder } from '../../logic/folderSync';

interface DeviceFoldersProps {
  folders: readonly DeviceFolder[];
  disabled: boolean;
  onRemove: (folder: DeviceFolder) => void;
}

/** The imported folders, each with a button that takes it out of this browser (#1629). */
export function DeviceFolders({ folders, disabled, onRemove }: DeviceFoldersProps) {
  const { t } = useTranslation();
  return (
    <List dense disablePadding>
      {folders.map((folder) => (
        <ListItem
          key={folder.id}
          disableGutters
          secondaryAction={
            <IconButton
              disabled={disabled}
              aria-label={t('games.melodiq_notes.stage.remove_named', { name: folder.name })}
              onClick={() => onRemove(folder)}
            >
              <DeleteIcon />
            </IconButton>
          }
        >
          <ListItemIcon sx={{ minWidth: 36 }}>
            <FolderIcon />
          </ListItemIcon>
          <ListItemText
            primary={folder.name}
            secondary={t('games.melodiq_notes.stage.folder_scores', { count: folder.songCount })}
            slotProps={{ primary: { noWrap: true } }}
          />
        </ListItem>
      ))}
    </List>
  );
}
