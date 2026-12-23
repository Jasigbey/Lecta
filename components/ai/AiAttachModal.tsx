import React, { useEffect, useState } from 'react';
import {
  Camera,
  Image as ImageIcon,
  FileText,
  Smartphone,
  ArrowLeft,
  X,
} from 'lucide-react-native';
import { Books3D as BookOpen } from '../common/Emoji3D';
import { GlassActionModal, PopoverAnchor } from '../common/GlassActionModal';

interface AiAttachModalProps {
  visible: boolean;
  anchor?: PopoverAnchor | null;
  onClose: () => void;
  onPickCamera: () => void;
  onPickGallery: () => void;
  onPickCourseMaterial: () => void;
  onPickDoc: () => void;
  colors: any;
}

export function AiAttachModal({
  visible,
  anchor,
  onClose,
  onPickCamera,
  onPickGallery,
  onPickCourseMaterial,
  onPickDoc,
  colors,
}: AiAttachModalProps) {
  const [step, setStep] = useState<'main' | 'docSource'>('main');

  useEffect(() => {
    if (!visible) {
      setStep('main');
    }
  }, [visible]);

  const handleClose = () => {
    setStep('main');
    onClose();
  };

  if (step === 'docSource') {
    return (
      <GlassActionModal
        visible={visible}
        anchor={anchor}
        onClose={handleClose}
        previewTitle="PDF / Document"
        previewSubtitle="Where would you like to pick from?"
        actions={[
          {
            key: 'course-materials',
            label: 'Course Materials',
            icon: <BookOpen size={19} color={colors.primary} />,
            onPress: onPickCourseMaterial,
          },
          {
            key: 'phone-apps',
            label: 'Other Apps on Phone',
            icon: <Smartphone size={19} color={colors.text} />,
            onPress: onPickDoc,
          },
          {
            key: 'back',
            label: 'Back',
            dividerBefore: true,
            keepOpen: true,
            icon: <ArrowLeft size={19} color={colors.textSecondary} />,
            onPress: () => setStep('main'),
          },
          {
            key: 'cancel',
            label: 'Cancel',
            icon: <X size={19} color={colors.textSecondary} />,
            onPress: handleClose,
          },
        ]}
      />
    );
  }

  return (
    <GlassActionModal
      visible={visible}
      anchor={anchor}
      onClose={handleClose}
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
          keepOpen: true,
          icon: <FileText size={19} color={colors.text} />,
          onPress: () => setStep('docSource'),
        },
        {
          key: 'cancel',
          label: 'Cancel',
          dividerBefore: true,
          icon: <X size={19} color={colors.textSecondary} />,
          onPress: handleClose,
        },
      ]}
    />
  );
}
