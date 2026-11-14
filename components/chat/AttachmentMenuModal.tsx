import React from 'react';
import { Camera, Image as ImageIcon, FileText, X } from 'lucide-react-native';
import { GlassActionModal, PopoverAnchor } from '../common/GlassActionModal';

interface AttachmentMenuModalProps {
  visible: boolean;
  anchor?: PopoverAnchor | null;
  onClose: () => void;
  onPickCamera: () => void;
  onPickGallery: () => void;
  onPickDocument: () => void;
  colors: any;
}

export function AttachmentMenuModal({
  visible,
  anchor,
  onClose,
  onPickCamera,
  onPickGallery,
  onPickDocument,
  colors,
}: AttachmentMenuModalProps) {
  return (
    <GlassActionModal
      visible={visible}
      anchor={anchor}
      onClose={onClose}
      previewTitle="Share Attachment"
      actions={[
        {
          key: 'camera',
          label: 'Camera',
          icon: <Camera size={19} color={colors.text} />,
          onPress: onPickCamera,
        },
        {
          key: 'gallery',
          label: 'Gallery',
          icon: <ImageIcon size={19} color={colors.text} />,
          onPress: onPickGallery,
        },
        {
          key: 'document',
          label: 'Document',
          icon: <FileText size={19} color={colors.text} />,
          onPress: onPickDocument,
        },
        {
          key: 'cancel',
          label: 'Cancel',
          dividerBefore: true,
          icon: <X size={19} color={colors.textSecondary} />,
          onPress: onClose,
        },
      ]}
    />
  );
}
