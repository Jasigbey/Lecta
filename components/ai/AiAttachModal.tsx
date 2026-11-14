import React from 'react';
import { Camera, Image as ImageIcon, FileText, X } from 'lucide-react-native';
import { GlassActionModal, PopoverAnchor } from '../common/GlassActionModal';

interface AiAttachModalProps {
  visible: boolean;
  anchor?: PopoverAnchor | null;
  onClose: () => void;
  onPickCamera: () => void;
  onPickGallery: () => void;
  onPickDoc: () => void;
  colors: any;
}

export function AiAttachModal({
  visible,
  anchor,
  onClose,
  onPickCamera,
  onPickGallery,
  onPickDoc,
  colors,
}: AiAttachModalProps) {
  return (
    <GlassActionModal
      visible={visible}
      anchor={anchor}
      onClose={onClose}
      previewTitle="Attach Study Material"
      actions={[
        {
          key: 'camera',
          label: 'Camera',
          icon: <Camera size={19} color={colors.text} />,
          onPress: onPickCamera,
        },
        {
          key: 'photo',
          label: 'Photo',
          icon: <ImageIcon size={19} color={colors.text} />,
          onPress: onPickGallery,
        },
        {
          key: 'doc',
          label: 'PDF / Doc',
          icon: <FileText size={19} color={colors.text} />,
          onPress: onPickDoc,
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
