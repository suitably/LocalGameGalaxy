import ArrowRightAltRoundedIcon from '@mui/icons-material/ArrowRightAltRounded';
import CircleOutlinedIcon from '@mui/icons-material/CircleOutlined';
import DiamondOutlinedIcon from '@mui/icons-material/DiamondOutlined';
import HorizontalRuleRoundedIcon from '@mui/icons-material/HorizontalRuleRounded';
import ImageRoundedIcon from '@mui/icons-material/ImageRounded';
import NearMeRoundedIcon from '@mui/icons-material/NearMeRounded';
import PanToolRoundedIcon from '@mui/icons-material/PanToolRounded';
import RectangleOutlinedIcon from '@mui/icons-material/RectangleOutlined';
import TextFieldsRoundedIcon from '@mui/icons-material/TextFieldsRounded';
import type { DrawingToolType } from './drawingTools';

export type DrawingIcon = typeof ImageRoundedIcon;

/** Tools of the "more" menu, in its order. */
export const MORE_TOOLS: readonly { tool: DrawingToolType; Icon: DrawingIcon }[] = [
  { tool: 'line', Icon: HorizontalRuleRoundedIcon },
  { tool: 'arrow', Icon: ArrowRightAltRoundedIcon },
  { tool: 'rectangle', Icon: RectangleOutlinedIcon },
  { tool: 'ellipse', Icon: CircleOutlinedIcon },
  { tool: 'diamond', Icon: DiamondOutlinedIcon },
  { tool: 'text', Icon: TextFieldsRoundedIcon },
  { tool: 'image', Icon: ImageRoundedIcon },
  { tool: 'selection', Icon: NearMeRoundedIcon },
  { tool: 'hand', Icon: PanToolRoundedIcon },
];
