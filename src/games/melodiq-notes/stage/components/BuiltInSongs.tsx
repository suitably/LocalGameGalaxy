import { Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DEMO_SONGS } from '../../demoSongs';
import type { DemoSong } from '../../types';
import { DeviceSongButton } from './DeviceSongButton';

/** The songs that come with the app: always there, without a file or a server (#1379). */
export function BuiltInSongs({ onPlay }: { onPlay: (song: DemoSong) => void }) {
  const { t } = useTranslation();
  return (
    <Stack spacing={1} component="section" aria-labelledby="notes-built-in-songs">
      <Typography id="notes-built-in-songs" variant="subtitle2" component="h3">
        {t('games.melodiq_notes.stage.builtin_songs')}
      </Typography>
      {DEMO_SONGS.map((song) => (
        <DeviceSongButton
          key={song.id}
          title={song.title}
          artist={song.artist}
          onClick={() => onPlay(song)}
        />
      ))}
    </Stack>
  );
}
