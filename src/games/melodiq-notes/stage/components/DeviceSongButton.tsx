import { Button } from '@mui/material';
import PlayIcon from '@mui/icons-material/PlayArrowRounded';

interface DeviceSongButtonProps {
  title: string;
  artist: string;
  fileName?: string;
  onClick: () => void;
}

/** A song of this device in the picker: built in, or imported from a folder. */
export function DeviceSongButton({ title, artist, fileName, onClick }: DeviceSongButtonProps) {
  return (
    <Button
      variant="outlined"
      startIcon={<PlayIcon />}
      sx={{ flex: 1, justifyContent: 'flex-start', textAlign: 'left', textTransform: 'none' }}
      title={fileName}
      onClick={onClick}
    >
      {title}
      {artist ? ` · ${artist}` : ''}
    </Button>
  );
}
