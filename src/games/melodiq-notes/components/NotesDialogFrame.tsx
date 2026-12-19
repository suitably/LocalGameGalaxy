/**
 * Dark dialog frame with title and close button for Melodiq Notes [ID: COMP-NOTES-DIALOG-FRAME]
 */
import React from 'react';
import { Dialog, type SxProps, type Theme } from '@mui/material';
import { DialogTitleBar } from '../../../components/common/DialogTitleBar';

interface NotesDialogFrameProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  maxWidth: 'xs' | 'sm';
  /** Covers the whole screen (on a phone); the close button stays in the title. */
  fullScreen?: boolean;
  titleSx?: SxProps<Theme>;
  children: React.ReactNode;
}

export const NotesDialogFrame: React.FC<NotesDialogFrameProps> = ({
  open,
  onClose,
  title,
  maxWidth,
  fullScreen = false,
  titleSx = { pb: 1 },
  children,
}) => {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth={maxWidth}
      fullWidth
      fullScreen={fullScreen}
      PaperProps={{
        sx: {},
      }}
    >
      <DialogTitleBar title={title} sx={titleSx} onClose={onClose} />
      {children}
    </Dialog>
  );
};
