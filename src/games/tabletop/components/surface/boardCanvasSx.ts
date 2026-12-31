/**
 * Style of the table canvas: size, pan/zoom transform and felt [ID: GAME-TABLETOP-BOARD-CANVAS-SX]
 */
import type { SxProps, Theme } from '@mui/material';
import type { ViewTransform } from '../../logic/fitView';
import { KEEP_COLORS } from '../../../../lib/themeForcedColors';

/** Classic green felt when the game sets no colour. */
const FELT = '#1e3d2f';

export function boardCanvasSx(
  table: { width: number; height: number; backgroundColor?: string },
  transform: ViewTransform,
  image: string | undefined,
  animate: boolean,
): SxProps<Theme> {
  return {
    position: 'absolute',
    left: 0,
    top: 0,
    width: table.width,
    height: table.height,
    transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
    transformOrigin: '0 0',
    bgcolor: table.backgroundColor || FELT,
    backgroundImage: image ? `url(${image})` : undefined,
    backgroundSize: 'cover',
    boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
    borderRadius: 5,
    transition: animate ? 'transform 0.3s ease' : 'none',
    ...KEEP_COLORS,
  };
}
