import React, { useCallback, useEffect, useState } from 'react';
import { SignedImage } from '../common/SignedImage';
import {
  View,
  Text,
  Pressable,
  Modal,
  FlatList,
  Alert,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Plus } from 'lucide-react-native';
import { ArcSpinner } from '../common/ArcSpinner';
import { STICKER_PACKS, SavedSticker, loadSavedStickers, saveSavedStickers } from '../../lib/stickers';
import { pickChatImage, uploadChatAttachment, StickerPayload } from '../../lib/chat-attachments';
import { toast } from '../../lib/toast';

interface StickerTrayProps {
  visible: boolean;
  userId?: string;
  isDarkMode: boolean;
  onClose: () => void;
  onSend: (sticker: StickerPayload) => void;
}

const BLUE = '#0a0a0a';
const MINE = 'mine';

export function StickerTray({ visible, userId, isDarkMode, onClose, onSend }: StickerTrayProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<string>(STICKER_PACKS[0].key);
  const [mine, setMine] = useState<SavedSticker[]>([]);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (visible && userId) loadSavedStickers(userId).then(setMine);
  }, [visible, userId]);

  const sheetBg = isDarkMode ? '#1c1c1e' : '#f2f2f7';
  const text = isDarkMode ? '#ffffff' : '#000000';
  const muted = isDarkMode ? '#8e8e93' : '#6b6b70';
  const cols = 4;
  const cell = Math.floor((width - 24) / cols);

  const addSticker = useCallback(async () => {
    if (!userId || adding) return;
    const picked = await pickChatImage(false);
    if (!picked) return;
    setAdding(true);
    try {
      const url = await uploadChatAttachment(
        picked.uri,
        `sticker_${picked.name}`,
        picked.mimeType,
        userId
      );
      const next: SavedSticker[] = [
        { id: `${Date.now()}`, url, width: picked.width, height: picked.height },
        ...mine,
      ];
      setMine(next);
      await saveSavedStickers(userId, next);
    } catch (err: any) {
      toast.fromAlert('Could not add sticker', err?.message || 'Please try again.');
    } finally {
      setAdding(false);
    }
  }, [userId, adding, mine]);

  const removeSticker = (s: SavedSticker) => {
    Alert.alert('Remove sticker?', 'It will be removed from your stickers.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          const next = mine.filter((m) => m.id !== s.id);
          setMine(next);
          if (userId) await saveSavedStickers(userId, next);
        },
      },
    ]);
  };

  const pack = STICKER_PACKS.find((p) => p.key === tab);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.flex}>
        <Pressable accessibilityRole="button" style={styles.flex} onPress={onClose} />
        <View style={[styles.sheet, { backgroundColor: sheetBg, paddingBottom: Math.max(insets.bottom, 10) }]}>
          <View style={styles.grabber} />

          {tab === MINE ? (
            <FlatList
              key="mine"
              data={[{ id: '__add__' } as SavedSticker, ...mine]}
              numColumns={cols}
              keyExtractor={(i) => i.id}
              style={styles.grid}
              renderItem={({ item }) =>
                item.id === '__add__' ? (
                  <Pressable accessibilityRole="button"
                    onPress={addSticker}
                    style={[styles.cell, { width: cell, height: cell }]}
                  >
                    <View style={[styles.addTile, { borderColor: muted }]}>
                      {adding ? <ArcSpinner size={22} color={text} /> : <Plus size={26} color={text} />}
                    </View>
                    <Text style={[styles.addLabel, { color: muted }]}>Add</Text>
                  </Pressable>
                ) : (
                  <Pressable accessibilityRole="button"
                    onPress={() => {
                      onSend({ url: item.url, width: item.width, height: item.height });
                      onClose();
                    }}
                    onLongPress={() => removeSticker(item)}
                    style={[styles.cell, { width: cell, height: cell }]}
                  >
                    <SignedImage source={{ uri: item.url }} style={styles.stickerImg} resizeMode="contain" />
                  </Pressable>
                )
              }
            />
          ) : (
            <FlatList
              key={tab}
              data={pack?.stickers ?? []}
              numColumns={cols}
              keyExtractor={(e, i) => `${e}-${i}`}
              style={styles.grid}
              renderItem={({ item }) => (
                <Pressable accessibilityRole="button"
                  onPress={() => {
                    onSend({ emoji: item });
                    onClose();
                  }}
                  style={[styles.cell, { width: cell, height: cell }]}
                >
                  <Text style={styles.emoji}>{item}</Text>
                </Pressable>
              )}
            />
          )}

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabs}
            style={styles.tabsWrap}
          >
            <Pressable accessibilityRole="button"
              onPress={() => setTab(MINE)}
              style={[styles.tab, tab === MINE && { backgroundColor: isDarkMode ? '#3a3a3c' : '#ffffff' }]}
            >
              <Text style={[styles.tabText, { color: tab === MINE ? text : text }]}>My stickers</Text>
            </Pressable>
            {STICKER_PACKS.map((p) => (
              <Pressable accessibilityRole="button"
                key={p.key}
                onPress={() => setTab(p.key)}
                style={[styles.tab, tab === p.key && { backgroundColor: isDarkMode ? '#3a3a3c' : '#ffffff' }]}
              >
                <Text style={styles.tabIcon}>{p.icon}</Text>
              </Pressable>
            ))}
          </ScrollView>
          {tab === MINE && mine.length > 0 ? (
            <Text style={[styles.hint, { color: muted }]}>Press and hold a sticker to remove it</Text>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sheet: {
    height: 400,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(128,128,128,0.4)',
    marginBottom: 8,
  },
  grid: { flex: 1 },
  cell: { alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 46 },
  stickerImg: { width: '82%', height: '82%' },
  addTile: {
    width: '70%',
    height: '70%',
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addLabel: { fontSize: 11, marginTop: 3 },
  tabsWrap: { flexGrow: 0, marginTop: 6 },
  tabs: { gap: 6, alignItems: 'center', paddingVertical: 4 },
  tab: {
    minWidth: 44,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIcon: { fontSize: 22 },
  tabText: { fontSize: 13, fontWeight: '600' },
  hint: { fontSize: 11, textAlign: 'center', marginTop: 4 },
});
