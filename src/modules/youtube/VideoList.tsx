import { Avatar, List, ListItemAvatar, ListItemButton, ListItemText } from '@mui/material';

/** What the list shows of a found video. */
interface ListedVideo {
  id: string;
  title: string;
  uploader: string;
  duration_string: string;
  thumbnail: string;
}

interface VideoListProps<Video extends ListedVideo> {
  videos: readonly Video[];
  isSelected: (video: Video) => boolean;
  onSelect: (video: Video) => void;
  disabled?: boolean;
}

/** Found YouTube videos to choose one from. */
export function VideoList<Video extends ListedVideo>({
  videos,
  isSelected,
  onSelect,
  disabled,
}: VideoListProps<Video>) {
  return (
    <List dense disablePadding>
      {videos.map((video) => (
        <ListItemButton
          key={video.id}
          selected={isSelected(video)}
          disabled={disabled}
          onClick={() => onSelect(video)}
          sx={{ borderRadius: 1 }}
        >
          <ListItemAvatar>
            <Avatar variant="rounded" src={video.thumbnail} sx={{ width: 64, height: 36, mr: 1 }} />
          </ListItemAvatar>
          <ListItemText
            primary={video.title}
            primaryTypographyProps={{ noWrap: true }}
            secondary={`${video.uploader} · ${video.duration_string}`}
          />
        </ListItemButton>
      ))}
    </List>
  );
}
