import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  Image,
  StatusBar,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X, Share2 } from 'lucide-react-native';
import { shareRemoteFile } from '../../lib/file-viewer';

export interface ViewingImageState {
  url: string;
  name?: string;
  caption?: string;
  time?: string;
  isMe?: boolean;
}

interface ImageViewerModalProps {
  viewingImage: ViewingImageState | null;
  onClose: () => void;
}

export function ImageViewerModal({ viewingImage, onClose }: ImageViewerModalProps) {
  if (!viewingImage) return null;

  return (
    <Modal
      visible={!!viewingImage}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <StatusBar barStyle="light-content" />
        <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
          <View style={styles.header}>
            <TouchableOpacity style={styles.iconBtn} onPress={onClose}>
              <X size={24} color="#ffffff" />
            </TouchableOpacity>

            <View style={styles.titleWrap}>
              <Text style={styles.title} numberOfLines={1}>
                {viewingImage.name || 'Photo'}
              </Text>
              {viewingImage.time && (
                <Text style={styles.subtitle}>{viewingImage.time}</Text>
              )}
            </View>

            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() =>
                shareRemoteFile(viewingImage.url, viewingImage.name || 'image.jpg')
              }
            >
              <Share2 size={20} color="#ffffff" />
            </TouchableOpacity>
          </View>

          <View style={styles.body}>
            <Image
              source={{ uri: viewingImage.url }}
              style={styles.image}
              resizeMode="contain"
            />
          </View>

          {viewingImage.caption ? (
            <View style={styles.footer}>
              <Text style={styles.captionText}>{viewingImage.caption}</Text>
            </View>
          ) : null}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    alignItems: 'center',
    marginHorizontal: 12,
  },
  title: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  subtitle: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 12,
    marginTop: 2,
  },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  footer: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  captionText: {
    color: '#ffffff',
    fontSize: 14,
    textAlign: 'center',
  },
});
