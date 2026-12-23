import React, { useEffect, useState } from 'react';
import { SignedImage } from '../common/SignedImage';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  FlatList,
  StatusBar,
  StyleSheet,
  Platform,
  useWindowDimensions,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X, Share2 } from 'lucide-react-native';
import { shareRemoteFile } from '../../lib/file-viewer';

export interface ViewingImageState {
  url: string;
  name?: string;
  caption?: string;
  time?: string;
  isMe?: boolean;
  /** When a message holds several photos, the whole set (swipe between them). */
  images?: { url: string; name?: string }[];
  index?: number;
}

interface ImageViewerModalProps {
  viewingImage: ViewingImageState | null;
  onClose: () => void;
}

export function ImageViewerModal({ viewingImage, onClose }: ImageViewerModalProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [page, setPage] = useState(0);

  const images = viewingImage?.images && viewingImage.images.length > 0
    ? viewingImage.images
    : viewingImage
    ? [{ url: viewingImage.url, name: viewingImage.name }]
    : [];
  const startIndex = viewingImage?.index ?? 0;

  useEffect(() => {
    setPage(startIndex);
  }, [viewingImage, startIndex]);

  if (!viewingImage) return null;

  const topPad = Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0) + 8;
  const current = images[Math.min(page, images.length - 1)];

  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setPage(Math.round(e.nativeEvent.contentOffset.x / width));
  };

  return (
    <Modal visible transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={styles.container}>
        <StatusBar barStyle="light-content" />

        <FlatList
          data={images}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(it, i) => `${it.url}-${i}`}
          initialScrollIndex={Math.min(startIndex, images.length - 1)}
          getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          onMomentumScrollEnd={onMomentumEnd}
          scrollEnabled={images.length > 1}
          renderItem={({ item }) => (
            <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
              <SignedImage source={{ uri: item.url }} style={styles.image} resizeMode="contain" />
            </View>
          )}
        />

        {/* Floating, inset controls: never touch the screen edges */}
        <View pointerEvents="box-none" style={[styles.header, { paddingTop: topPad }]}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" style={styles.iconBtn} onPress={onClose} activeOpacity={0.8}>
            <X size={20} color="#ffffff" />
          </TouchableOpacity>

          <View style={styles.titleWrap} pointerEvents="none">
            <Text style={styles.title} numberOfLines={1}>
              {images.length > 1 ? `${page + 1} of ${images.length}` : current?.name || 'Photo'}
            </Text>
            {viewingImage.time ? <Text style={styles.subtitle}>{viewingImage.time}</Text> : null}
          </View>

          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share"
            style={styles.iconBtn}
            activeOpacity={0.8}
            onPress={() => shareRemoteFile(current.url, current.name || 'image.jpg')}
          >
            <Share2 size={18} color="#ffffff" />
          </TouchableOpacity>
        </View>

        {viewingImage.caption ? (
          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
            <Text style={styles.captionText}>{viewingImage.caption}</Text>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  image: { width: '100%', height: '100%' },
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingBottom: 12,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 999,
    backgroundColor: 'rgba(60, 60, 67, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: { flex: 1, alignItems: 'center', marginHorizontal: 12 },
  title: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  subtitle: { color: 'rgba(255, 255, 255, 0.65)', fontSize: 12, marginTop: 2 },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 24,
    paddingTop: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  captionText: { color: '#ffffff', fontSize: 15, textAlign: 'center' },
});
