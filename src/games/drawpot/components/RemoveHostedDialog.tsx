/**
 * Asks before a hosted pot leaves this device's list [ID: DRAWPOT-REMOVE-HOSTED]
 *
 * The entry may hold the only host key (#2200). While the pot is online the dialog says so and
 * offers the host link and deleting the pot, which asks once more. Mount it per question.
 */
import React, { useState } from 'react';
import { Button, DialogContentText, Stack, TextField } from '@mui/material';
import DeleteRoundedIcon from '@mui/icons-material/DeleteRounded';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { useCopyToClipboard } from '../../../hooks/useCopyToClipboard';
import { CopyLinkButton } from '../../../modules/sharing/ShareLinkBlock';
import { adminLink, backendFromServer } from '../logic/api';
import type { HostedPot } from '../logic/localStore';

interface RemoveHostedDialogProps {
  pot: HostedPot;
  expired: boolean;
  /** Formatted day until which the pot stays online. */
  expires: string;
  onRemove: () => void;
  onDelete: () => void;
  onCancel: () => void;
}

export const RemoveHostedDialog: React.FC<RemoveHostedDialogProps> = ({
  pot,
  expired,
  expires,
  onRemove,
  onDelete,
  onCancel,
}) => {
  const { t } = useTranslation();
  const { copied, copy } = useCopyToClipboard();
  const [showLink, setShowLink] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const link = adminLink(pot.id, pot.adminKey, backendFromServer(pot.server));

  if (confirmDelete)
    return (
      // own key: a second dialog, which takes the focus and is announced
      <ConfirmDialog
        key="delete"
        open
        title={t('drawpot.admin.deleteTitle')}
        message={t('drawpot.admin.deleteMessage')}
        confirmText={t('drawpot.admin.delete')}
        confirmColor="error"
        onCancel={onCancel}
        onConfirm={onDelete}
      />
    );

  return (
    <ConfirmDialog
      key="remove"
      open
      title={t('drawpot.home.forgetHosted')}
      message={
        expired ? (
          t('drawpot.home.forgetMessage')
        ) : (
          <Stack spacing={2}>
            <DialogContentText>
              {t('drawpot.home.forgetHostedMessage', { title: pot.title, date: expires })}
            </DialogContentText>
            <Stack spacing={1}>
              <CopyLinkButton
                url={link}
                variant="outlined"
                fullWidth
                copyLabel={t('drawpot.home.copyHostLink')}
                copied={copied}
                onCopy={() => void copy(link).then((ok) => setShowLink(!ok))}
              />
              {showLink && (
                <TextField
                  value={link}
                  size="small"
                  fullWidth
                  label={t('drawpot.admin.hostLink')}
                  slotProps={{ htmlInput: { readOnly: true } }}
                  onFocus={(e) => e.target.select()}
                />
              )}
              <Button
                variant="outlined"
                color="error"
                fullWidth
                startIcon={<DeleteRoundedIcon />}
                onClick={() => setConfirmDelete(true)}
              >
                {t('drawpot.admin.delete')}
              </Button>
            </Stack>
          </Stack>
        )
      }
      confirmText={t('drawpot.home.forgetHosted')}
      confirmColor="error"
      onCancel={onCancel}
      onConfirm={onRemove}
    />
  );
};
