import React from 'react';
import { Eye, Download, Share2, X } from 'lucide-react-native';
import { GlassActionModal, PopoverAnchor } from '../common/GlassActionModal';
import { CircularDownloadProgress } from '../common/CircularDownloadProgress';

export interface SelectedDocState {
  id: string;
  url: string;
  name: string;
  size: string;
}

interface DocumentDetailsModalProps {
  selectedDoc: SelectedDocState | null;
  anchor?: PopoverAnchor | null;
  onClose: () => void;
  onOpenDirectly: () => void;
  onDownload: () => void;
  onShare: () => void;
  downloading: boolean;
  downloadProgress?: number | null;
  colors: any;
  isDarkMode: boolean;
}

export function DocumentDetailsModal({
  selectedDoc,
  anchor,
  onClose,
  onOpenDirectly,
  onDownload,
  onShare,
  downloading,
  downloadProgress = null,
  colors,
  isDarkMode,
}: DocumentDetailsModalProps) {
  return (
    <GlassActionModal
      visible={!!selectedDoc}
      anchor={anchor}
      onClose={onClose}
      previewTitle={selectedDoc?.name}
      previewSubtitle={selectedDoc?.size}
      actions={[
        {
          key: 'open',
          label: 'Open / View',
          icon: <Eye size={19} color={colors.text} />,
          onPress: onOpenDirectly,
        },
        {
          key: 'download',
          label: downloading ? `Downloading ${Math.round((downloadProgress ?? 0) * 100)}%` : 'Save to Device',
          icon: downloading ? (
            <CircularDownloadProgress
              progress={downloadProgress ?? 0.04}
              size={20}
              color={colors.text}
              textColor={colors.text}
              trackColor={isDarkMode ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.14)'}
              showPercent={false}
            />
          ) : (
            <Download size={19} color={colors.text} />
          ),
          onPress: onDownload,
        },
        {
          key: 'share',
          label: 'Share',
          icon: <Share2 size={19} color={colors.text} />,
          onPress: onShare,
        },
        {
          key: 'close',
          label: 'Cancel',
          dividerBefore: true,
          icon: <X size={19} color={colors.textSecondary} />,
          onPress: onClose,
        },
      ]}
    />
  );
}
