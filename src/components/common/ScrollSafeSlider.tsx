import React, { useEffect, useRef } from 'react';
import { Slider, type SliderProps } from '@mui/material';
import { holdSliderTouches, SLIDER_TOUCH_ACTION } from '../../lib/sliderTouch';

/**
 * MUI `Slider` for pages and dialogs that scroll: a finger that swipes up or down over it scrolls,
 * a tap or a sideways drag sets the value. Mouse and keyboard work as in MUI. Horizontal only.
 */
export const ScrollSafeSlider: React.FC<Omit<SliderProps, 'ref' | 'orientation'>> = ({
  style,
  ...slider
}) => {
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => (root.current ? holdSliderTouches(root.current) : undefined), []);
  return <Slider {...slider} ref={root} style={{ ...style, touchAction: SLIDER_TOUCH_ACTION }} />;
};
