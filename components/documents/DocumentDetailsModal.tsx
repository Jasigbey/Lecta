import React from 'react';
import { PopModal, PopCard } from '../common/PopModal';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import {
  X,
  Download,
  Trash2,
  Share2,
  ExternalLink,
  CheckCircle2,
  HardDrive,
  Calendar,
  User,
} from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { router } from 'expo-router';
import { shareRemoteFile } from '../../lib/file-viewer';
import { IosSquircleIcon, SquircleIconName } from '../common/IosSquircleIcon';
import { CircularDownloadProgress } from '../common/CircularDownloadProgress';

export interface DocumentModalData {
  id: string;
  name: string;
  size: string;
  date: string;
  author: string;
  type: string;
  file_url: string;
  courseCode: string;
  courseColor: string;
  courseBgColor: string;
}

interface DocumentDetailsModalProps {
  visible: boolean;
  document: DocumentModalData | null;
  isOffline: boolean;
  isDownloading: boolean;
  downloadProgress?: number | null;
  isRep: boolean;
  onClose: () => void;
  onDownload: () => void;
  onRemoveOffline: () => void;
  onDeleteMaterial?: () => void;
}

export function DocumentDetailsModal({
  visible,
  document,
  isOffline,
  isDownloading,
  downloadProgress = null,
  isRep,
  onClose,
  onDownload,
  onRemoveOffline,
  onDeleteMaterial,
}: DocumentDetailsModalProps) {
  const { colors, isDarkMode } = useTheme();
  const monoBg = isDarkMode ? '#ffffff' : '#000000';
  const monoFg = isDarkMode ? '#000000' : '#ffffff';

  if (!document) return null;

  const getSquircleName = (): SquircleIconName => {
    if (document.type === 'pptx') return 'slides';
    if (document.type === 'zip') return 'archive';
    return 'doc';
  };

  const getTypeName = () => {
    switch (document.type) {
      case 'pptx':
        return 'PowerPoint Slides (.pptx)';
      case 'docx':
        return 'Word Document (.docx)';
      case 'zip':
        return 'Archive File (.zip)';
      default:
        return 'PDF Document (.pdf)';
    }
  };

  const handlePreview = () => {
    onClose();
    router.push({
      pathname: '/document-reader',
      params: {
        docId: document.id,
        url: document.file_url,
        name: document.name,
        courseCode: document.courseCode,
        courseColor: document.courseColor,
        courseBgColor: document.courseBgColor,
        size: document.size,
        date: document.date,
        author: document.author,
      },
    });
  };

  const handleShare = () => {
    shareRemoteFile(document.file_url, document.name);
  };

  return (
    <PopModal
      visible={visible}
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity accessibilityRole="button" style={styles.backdrop} activeOpacity={1} onPress={onClose} />
        
        <PopCard style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
          {/* Header handle */}
          <View style={[styles.dragHandle, { backgroundColor: colors.cardBorder }]} />

          {/* Close button */}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" style={[styles.closeBtn, { backgroundColor: colors.inputBg }]} onPress={onClose}>
            <X size={18} color={monoBg} />
          </TouchableOpacity>

          {/* Document Header Preview */}
          <View style={styles.docHeader}>
            <IosSquircleIcon
              name={getSquircleName()}
              color={monoBg}
              iconColor={monoFg}
              size={56}
            />
            <View style={{ flex: 1 }}>
              <View style={[styles.courseBadge, { backgroundColor: document.courseBgColor }]}>
                <Text style={[styles.courseBadgeText, { color: document.courseColor }]}>
                  {document.courseCode}
                </Text>
              </View>
              <Text style={[styles.docTitle, { color: colors.text }]} numberOfLines={2}>
                {document.name}
              </Text>
              <Text style={[styles.docSubtitle, { color: colors.textSecondary }]}>
                {getTypeName()}
              </Text>
            </View>
          </View>

          {/* Offline Status Badge */}
          <View
            style={[
              styles.statusBanner,
              {
                backgroundColor: isDarkMode ? '#141414' : '#f6f6f8',
                borderColor: colors.cardBorder,
              },
            ]}
          >
            {isOffline ? (
              <>
                <CheckCircle2 size={16} color={monoBg} />
                <Text style={[styles.statusText, { color: monoBg }]}>
                  Saved to Offline Study Vault (Available without internet)
                </Text>
              </>
            ) : (
              <>
                <HardDrive size={16} color={monoBg} />
                <Text style={[styles.statusText, { color: colors.textSecondary }]}>
                  Available online · Tap below to save for offline study
                </Text>
              </>
            )}
          </View>

          {/* Details Grid */}
          <View style={[styles.infoGrid, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]}>
            <View style={styles.infoCol}>
              <View style={styles.infoRow}>
                <HardDrive size={13} color={monoBg} />
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>File size</Text>
              </View>
              <Text style={[styles.infoVal, { color: colors.text }]}>{document.size}</Text>
            </View>

            <View style={[styles.gridDivider, { backgroundColor: colors.cardBorder }]} />

            <View style={styles.infoCol}>
              <View style={styles.infoRow}>
                <Calendar size={13} color={monoBg} />
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Uploaded</Text>
              </View>
              <Text style={[styles.infoVal, { color: colors.text }]}>{document.date}</Text>
            </View>

            <View style={[styles.gridDivider, { backgroundColor: colors.cardBorder }]} />

            <View style={styles.infoCol}>
              <View style={styles.infoRow}>
                <User size={13} color={monoBg} />
                <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Author</Text>
              </View>
              <Text style={[styles.infoVal, { color: colors.text }]} numberOfLines={1}>
                {document.author}
              </Text>
            </View>
          </View>

          {/* Action Buttons */}
          <View style={styles.actionGroup}>
            {/* Primary Open/Preview Button */}
            <TouchableOpacity accessibilityRole="button"
              style={[styles.primaryBtn, { backgroundColor: monoBg, shadowColor: '#000000' }]}
              onPress={handlePreview}
              activeOpacity={0.85}
            >
              <ExternalLink size={18} color={monoFg} />
              <Text style={[styles.primaryBtnText, { color: monoFg }]}>Open & Read Document</Text>
            </TouchableOpacity>

            <View style={styles.secondaryRow}>
              {/* Toggle Offline */}
              <TouchableOpacity accessibilityRole="button"
                style={[
                  styles.secondaryBtn,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.cardBorder,
                  },
                ]}
                onPress={isOffline ? onRemoveOffline : onDownload}
                disabled={isDownloading}
                activeOpacity={0.8}
              >
                {isDownloading ? (
                  <>
                    <CircularDownloadProgress
                      progress={downloadProgress ?? 0.04}
                      size={22}
                      color={monoBg}
                      textColor={monoBg}
                      trackColor={isDarkMode ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.14)'}
                      showPercent={false}
                    />
                    <Text style={[styles.secondaryBtnText, { color: monoBg }]}>
                      {Math.round((downloadProgress ?? 0) * 100)}%
                    </Text>
                  </>
                ) : isOffline ? (
                  <>
                    <Trash2 size={16} color={colors.danger} />
                    <Text style={[styles.secondaryBtnText, { color: colors.danger }]}>
                      Remove Offline
                    </Text>
                  </>
                ) : (
                  <>
                    <Download size={16} color={monoBg} />
                    <Text style={[styles.secondaryBtnText, { color: monoBg }]}>
                      Save Offline
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              {/* Share File */}
              <TouchableOpacity accessibilityRole="button"
                style={[styles.secondaryBtn, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]}
                onPress={handleShare}
                activeOpacity={0.8}
              >
                <Share2 size={16} color={monoBg} />
                <Text style={[styles.secondaryBtnText, { color: monoBg }]}>Share</Text>
              </TouchableOpacity>
            </View>

            {/* Rep Delete Material Option */}
            {isRep && onDeleteMaterial && (
              <TouchableOpacity accessibilityRole="button"
                style={styles.deleteLink}
                onPress={onDeleteMaterial}
                activeOpacity={0.7}
              >
                <Trash2 size={14} color={colors.danger} />
                <Text style={[styles.deleteLinkText, { color: colors.danger }]}>Delete from Class Materials</Text>
              </TouchableOpacity>
            )}
          </View>
        </PopCard>
      </View>
    </PopModal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    shadowColor: '#000000',
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 20,
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 14,
  },
  closeBtn: {
    position: 'absolute',
    top: 16,
    right: 18,
    width: 32,
    height: 32,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
  },
  iconWrap: {
    width: 58,
    height: 58,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  courseBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    marginBottom: 4,
  },
  courseBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  docTitle: {
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 22,
  },
  docSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  infoGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 20,
  },
  infoCol: {
    flex: 1,
    alignItems: 'center',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 3,
  },
  infoLabel: {
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  infoVal: {
    fontSize: 13,
    fontWeight: '700',
  },
  gridDivider: {
    width: 1,
    height: 28,
  },
  actionGroup: {
    gap: 10,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#171717',
    paddingVertical: 15,
    borderRadius: 999,
    shadowColor: '#171717',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ffffff',
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 999,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  deleteLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    marginTop: 4,
  },
  deleteLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#e0605a',
  },
});
