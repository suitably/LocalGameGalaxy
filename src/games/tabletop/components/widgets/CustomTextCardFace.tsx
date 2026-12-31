import React from 'react';
import { Box, Typography } from '@mui/material';
import { customCardIndex } from './customCardIndex';

/** Narrower cards lie side by side (request dialogs) and have no room for an index. */
const MIN_INDEXED_WIDTH = 60;
const INDEX_LINE = '0.8rem';

interface CustomTextCardFaceProps {
  text: string;
  /** Background; the text is white on it. */
  color?: string;
  /** Width of the card, px. */
  width?: number;
  /** A hexagon or a disc has no corner: its text stays in the middle, without an index. */
  clipPath?: string;
}

/** Card with its own text (action cards, imported decks), readable in a fanned hand (#2255). */
export const CustomTextCardFace: React.FC<CustomTextCardFaceProps> = ({
  text,
  color,
  width = 80,
  clipPath,
}) => {
  const index = customCardIndex(text);
  const hasCorner = width >= MIN_INDEXED_WIDTH && !clipPath;
  const showIndex = hasCorner && index.length > 0;
  // Without an index a long text starts in the corner, so the strip shows the start of its lines.
  const fromCorner = hasCorner && !showIndex;

  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        bgcolor: color || '#f8fafc',
        color: color ? '#fff' : '#1e293b',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: showIndex ? 'space-between' : fromCorner ? 'flex-start' : 'center',
        px: 0.5,
        py: showIndex || fromCorner ? 0.5 : 1,
        textAlign: fromCorner ? 'left' : 'center',
        boxSizing: 'border-box',
      }}
    >
      {showIndex && (
        <Box aria-hidden data-testid="card-index" sx={{ flexShrink: 0 }}>
          {index.map((line, i) => (
            <Typography
              key={i}
              sx={{
                fontSize: '0.75rem',
                fontWeight: 800,
                lineHeight: INDEX_LINE,
                textAlign: 'left',
                whiteSpace: 'nowrap',
              }}
            >
              {line}
            </Typography>
          ))}
        </Box>
      )}
      <Typography
        variant="body2"
        fontWeight={800}
        // Close lines: three of them ("Wild Draw Four") fit under the index in extra large text.
        sx={{ wordBreak: 'break-word', fontSize: '1rem', lineHeight: 1.2, flexShrink: 0 }}
      >
        {text}
      </Typography>
      {/* As high as the index, so the text stays in the middle; gives way to a text that needs it. */}
      {showIndex && <Box sx={{ flex: `0 1 calc(${index.length} * ${INDEX_LINE})` }} />}
    </Box>
  );
};
