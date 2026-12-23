import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  Image,
  TextInput,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  useWindowDimensions,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X, ArrowUp, FileText, Plus } from 'lucide-react-native';
import { getDocumentTypeInfo, PickedMedia } from '../../lib/chat-attachments';

export interface PendingAttachmentState {
  type: 'image' | 'document';
  items: PickedMedia[];
  caption: string;
}

interface AttachmentPreviewModalProps {
  pendingAttachment: PendingAttachmentState | null;
  /** Max number of items the user may add (shows/hides the "+" tile). */
  maxItems: number;
  onClose: () => void;
  onCaptionChange: (text: string) => void;
  onRemoveItem: (index: number) => void;
  onAddMore: () => void;
  onSend: () => void;
}

const BLUE = '#0a0a0a';

export function AttachmentPreviewModal({
  pendingAttachment,
  maxItems,
  onClose,
  onCaptionChange,
  onRemoveItem,
  onAddMore,
  onSend,
}: AttachmentPreviewModalProps) {
  const { width } = useWindowDimensions();
  const pagerRef = useRef<FlatList<PickedMedia>>(null);
  const [page, setPage] = useState(0);
  const count = pendingAttachment?.items.length ?? 0;

  useEffect(() => {
    if (page > Math.max(0, count - 1)) setPage(Math.max(0, count - 1));
  }, [count, page]);

  const onPagerEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      setPage(Math.round(e.nativeEvent.contentOffset.x / width));
    },
    [width]
  );

  if (!pendingAttachment || count === 0) return null;
  const { type, items, caption } = pendingAttachment;
  const isImages = type === 'image';

  const title = isImages
    ? count > 1
      ? `${count} Photos`
      : 'Send Photo'
    : count > 1
    ? `${count} Documents`
    : 'Send Document';

  const goTo = (i: number) => {
    setPage(i);
    pagerRef.current?.scrollToIndex({ index: i, animated: true });
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <SafeAreaView style={styles.content} edges={['top', 'bottom']}>
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={styles.header}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" style={styles.closeBtn} onPress={onClose} hitSlop={8}>
                <X size={22} color="#ffffff" />
              </TouchableOpacity>
              <Text style={styles.headerTitle}>{title}</Text>
              <View style={styles.headerSpacer} />
            </View>

            <View style={styles.flex}>
              {isImages ? (
                <FlatList
                  ref={pagerRef}
                  data={items}
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  keyExtractor={(it) => it.uri}
                  onMomentumScrollEnd={onPagerEnd}
                  getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
                  renderItem={({ item }) => (
                    <View style={[styles.page, { width }]}>
                      <Image source={{ uri: item.uri }} style={styles.previewImage} resizeMode="contain" />
                    </View>
                  )}
                />
              ) : (
                <FlatList
                  data={items}
                  keyExtractor={(it) => it.uri}
                  contentContainerStyle={styles.docList}
                  renderItem={({ item, index }) => {
                    const info = getDocumentTypeInfo(item.name);
                    return (
                      <View style={styles.docRow}>
                        <View style={[styles.docIconBg, { backgroundColor: info.bgColor }]}>
                          <FileText size={24} color={info.color} />
                        </View>
                        <View style={styles.flex}>
                          <Text style={styles.docName} numberOfLines={2}>
                            {item.name}
                          </Text>
                          <Text style={styles.docSize}>
                            {info.ext} · {item.size}
                          </Text>
                        </View>
                        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={() => onRemoveItem(index)} hitSlop={10}>
                          <X size={20} color="rgba(255,255,255,0.7)" />
                        </TouchableOpacity>
                      </View>
                    );
                  }}
                />
              )}
            </View>

            {isImages && (
              <FlatList
                data={items}
                horizontal
                showsHorizontalScrollIndicator={false}
                keyExtractor={(it) => `t_${it.uri}`}
                style={styles.thumbStrip}
                contentContainerStyle={styles.thumbContent}
                renderItem={({ item, index }) => (
                  <TouchableOpacity accessibilityRole="button" activeOpacity={0.85} onPress={() => goTo(index)}>
                    <Image
                      source={{ uri: item.uri }}
                      style={[styles.thumb, index === page && styles.thumbActive]}
                    />
                    {count > 1 && (
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close"
                        style={styles.thumbRemove}
                        onPress={() => onRemoveItem(index)}
                        hitSlop={6}
                      >
                        <X size={11} color="#ffffff" />
                      </TouchableOpacity>
                    )}
                  </TouchableOpacity>
                )}
                ListFooterComponent={
                  count < maxItems ? (
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add" style={styles.addTile} onPress={onAddMore} activeOpacity={0.8}>
                      <Plus size={22} color="#ffffff" />
                    </TouchableOpacity>
                  ) : undefined
                }
              />
            )}

            {!isImages && count < maxItems && (
              <TouchableOpacity accessibilityRole="button" style={styles.addDocBtn} onPress={onAddMore} activeOpacity={0.8}>
                <Plus size={16} color="#ffffff" />
                <Text style={styles.addDocText}>Add more</Text>
              </TouchableOpacity>
            )}

            <View style={styles.bottomBar}>
              <TextInput
                style={styles.captionInput}
                placeholder="Add a caption..."
                placeholderTextColor="rgba(255,255,255,0.55)"
                value={caption}
                onChangeText={onCaptionChange}
                multiline
                maxLength={500}
              />
              <TouchableOpacity accessibilityRole="button" style={styles.sendBtn} onPress={onSend} activeOpacity={0.85}>
                <ArrowUp size={20} color="#ffffff" strokeWidth={2.8} />
                {count > 1 && (
                  <View style={styles.countBadge}>
                    <Text style={styles.countText}>{count}</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  overlay: { flex: 1, backgroundColor: '#000000' },
  content: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
  headerSpacer: { width: 36 },
  page: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  previewImage: { width: '100%', height: '100%' },
  docList: { padding: 16, gap: 10 },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  docIconBg: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docName: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  docSize: { color: 'rgba(255,255,255,0.6)', fontSize: 12, marginTop: 2 },
  thumbStrip: { flexGrow: 0, maxHeight: 76 },
  thumbContent: { paddingHorizontal: 16, paddingVertical: 8, gap: 8, alignItems: 'center' },
  thumb: { width: 54, height: 54, borderRadius: 10, opacity: 0.6 },
  thumbActive: { opacity: 1, borderWidth: 2, borderColor: '#ffffff' },
  thumbRemove: {
    position: 'absolute',
    top: -5,
    right: -5,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(60,60,67,0.95)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addTile: {
    width: 54,
    height: 54,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 0,
  },
  addDocBtn: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.14)',
    marginBottom: 8,
  },
  addDocText: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 10,
  },
  captionInput: {
    flex: 1,
    color: '#ffffff',
    fontSize: 16,
    maxHeight: 100,
    minHeight: 38,
    paddingHorizontal: 14,
    paddingTop: Platform.OS === 'ios' ? 9 : 6,
    paddingBottom: Platform.OS === 'ios' ? 9 : 6,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 999,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { color: '#000000', fontSize: 11, fontWeight: '700' },
});
