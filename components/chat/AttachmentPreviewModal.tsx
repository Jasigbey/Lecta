import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  Image,
  TextInput,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X, Send, FileText } from 'lucide-react-native';
import { getDocumentTypeInfo, PickedMedia } from '../../lib/chat-attachments';

interface PendingAttachmentState {
  type: 'image' | 'document';
  picked: PickedMedia;
  caption: string;
}

interface AttachmentPreviewModalProps {
  pendingAttachment: PendingAttachmentState | null;
  onClose: () => void;
  onCaptionChange: (text: string) => void;
  onSend: () => void;
}

export function AttachmentPreviewModal({
  pendingAttachment,
  onClose,
  onCaptionChange,
  onSend,
}: AttachmentPreviewModalProps) {
  if (!pendingAttachment) return null;

  const docInfo = getDocumentTypeInfo(pendingAttachment.picked.name);

  return (
    <Modal
      visible={!!pendingAttachment}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <SafeAreaView style={styles.content} edges={['top', 'bottom']}>
          <View style={styles.header}>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <X size={24} color="#ffffff" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>
              {pendingAttachment.type === 'image' ? 'Send Photo' : 'Send Document'}
            </Text>
            <View style={styles.headerSpacer} />
          </View>

          <View style={styles.mediaContainer}>
            {pendingAttachment.type === 'image' ? (
              <Image
                source={{ uri: pendingAttachment.picked.uri }}
                style={styles.previewImage}
                resizeMode="contain"
              />
            ) : (
              <View style={styles.docBox}>
                <View style={[styles.docIconBg, { backgroundColor: docInfo.bgColor }]}>
                  <FileText size={48} color={docInfo.color} />
                </View>
                <Text style={styles.docName} numberOfLines={2}>
                  {pendingAttachment.picked.name}
                </Text>
                <Text style={styles.docSize}>
                  {pendingAttachment.picked.size}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.bottomBar}>
            <TextInput
              style={styles.captionInput}
              placeholder="Add a caption..."
              placeholderTextColor="rgba(255,255,255,0.6)"
              value={pendingAttachment.caption}
              onChangeText={onCaptionChange}
              multiline
              maxLength={500}
            />
            <TouchableOpacity
              style={styles.sendBtn}
              onPress={onSend}
              activeOpacity={0.85}
            >
              <Send size={20} color="#ffffff" />
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: '#000000',
  },
  content: {
    flex: 1,
    justifyContent: 'space-between',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
  headerSpacer: {
    width: 40,
  },
  mediaContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  docBox: {
    alignItems: 'center',
    padding: 24,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 20,
    width: '85%',
  },
  docIconBg: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  docName: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 6,
  },
  docSize: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 13,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: 'rgba(255,255,255,0.1)',
    gap: 12,
  },
  captionInput: {
    flex: 1,
    color: '#ffffff',
    fontSize: 15,
    maxHeight: 100,
    paddingVertical: 8,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#2563eb',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
