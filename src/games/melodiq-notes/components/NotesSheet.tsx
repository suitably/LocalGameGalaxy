/**
 * Side panel for Melodiq Notes: bottom sheet on phones, right-hand drawer on larger screens, so
 * the stage stays in view while settings change [ID: COMP-NOTES-SHEET]
 */
import React from 'react';
import { SheetFrame } from '../../../components/common/SheetFrame';
import { useIsDesktop } from '../../../hooks/useBreakpoint';

interface NotesSheetProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
}

export const NotesSheet: React.FC<NotesSheetProps> = (props) => {
  const isDesktop = useIsDesktop();
  // the stage stays visible: lower sheet, no dimmed backdrop
  return (
    <SheetFrame
      {...props}
      anchor={isDesktop ? 'right' : 'bottom'}
      maxHeight="75dvh"
      clearBackdrop
    />
  );
};
