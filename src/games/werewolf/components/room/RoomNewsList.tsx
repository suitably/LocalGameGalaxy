/**
 * Who was voted out and whom the hunter shot, for every phone [ID: GAME-WEREWOLF-ROOM-NEWS]
 */
import React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { roomNewsText } from '../../logic/roomNewsText';
import type { WerewolfRoomView } from '../../logic/werewolfRoomView';

export const RoomNewsList: React.FC<{ view: WerewolfRoomView }> = ({ view }) => {
  const { t } = useTranslation();
  if (view.news.length === 0) return null;
  return (
    <Box textAlign="center" my={2}>
      {view.news.map((news, i) => (
        <Typography key={i} fontWeight="bold">
          {roomNewsText(news, view, t)}
        </Typography>
      ))}
    </Box>
  );
};
