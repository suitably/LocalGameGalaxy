import React, { useState } from 'react';
import { Alert, Box, Button, List, ListItem, ListItemText, Typography } from '@mui/material';
import { ConfirmDialog } from '../../../../components/common/ConfirmDialog';

export interface DeviceRow {
  id: string;
  name: string;
  details: string;
}

interface DeviceRowsProps {
  title: string;
  rows: DeviceRow[];
  error: string | null;
  removeLabel: string;
  confirmTitle: string;
  confirmText: (name: string) => string;
  onRemove: (id: string) => void;
  /** A further action per row, before the removing one. */
  action?: (id: string) => React.ReactNode;
}

/** Paired devices: name, dates and a removal that asks first. Nothing without any device. */
export const DeviceRows: React.FC<DeviceRowsProps> = (props) => {
  const { title, rows, error, removeLabel, confirmTitle, confirmText, onRemove, action } = props;
  const [asked, setAsked] = useState<DeviceRow | null>(null);
  if (rows.length === 0 && !error) return null;

  return (
    <Box sx={{ mt: 3 }}>
      <Typography variant="subtitle2" fontWeight={700}>
        {title}
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {error}
        </Alert>
      )}
      <List dense disablePadding>
        {rows.map((row) => (
          <ListItem key={row.id} disableGutters sx={{ flexWrap: 'wrap', columnGap: 1 }}>
            <ListItemText
              primary={row.name}
              secondary={row.details}
              sx={{ flex: '1 1 12rem', overflowWrap: 'anywhere' }}
            />
            {action?.(row.id)}
            <Button variant="text" color="error" onClick={() => setAsked(row)}>
              {removeLabel}
            </Button>
          </ListItem>
        ))}
      </List>
      <ConfirmDialog
        open={asked !== null}
        title={confirmTitle}
        message={confirmText(asked?.name ?? '')}
        confirmText={removeLabel}
        confirmColor="error"
        onConfirm={() => {
          if (asked) onRemove(asked.id);
          setAsked(null);
        }}
        onCancel={() => setAsked(null)}
      />
    </Box>
  );
};
