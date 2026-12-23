import React, { useMemo } from 'react';
import { View, Text, Image, Pressable, StyleSheet } from 'react-native';
import { AlertCircle } from 'lucide-react-native';
import { ArcSpinner } from '../common/ArcSpinner';
import type { UploadItemStatus } from '../../types/chat';

export interface GridImage {
  uri: string;
  width?: number;
  height?: number;
  /** Only set while an optimistic message is uploading. */
  status?: UploadItemStatus;
}

interface ChatImageGridProps {
  images: GridImage[];
  width: number;
  isDarkMode: boolean;
  onPress?: (index: number) => void;
  onLongPress?: (index: number) => void;
}

const GAP = 2;
const RADIUS = 18;
const MAX_TILES = 4;

interface Tile {
  x: number;
  y: number;
  w: number;
  h: number;
  index: number;
}

/** iMessage style layouts: 1 hero, 2 side by side, 3 = one tall + two stacked, 4+ = 2x2 grid. */
export function layoutImageGrid(
  images: GridImage[],
  width: number
): { height: number; tiles: Tile[] } {
  const n = Math.min(images.length, MAX_TILES);
  if (n <= 1) {
    const first = images[0];
    const ratio =
      first?.width && first?.height ? Math.min(1.5, Math.max(0.7, first.width / first.height)) : 4 / 3;
    const h = Math.min(width / ratio, width * 1.4);
    return { height: h, tiles: [{ x: 0, y: 0, w: width, h, index: 0 }] };
  }
  if (n === 2) {
    const w = (width - GAP) / 2;
    const h = w * 1.25;
    return {
      height: h,
      tiles: [
        { x: 0, y: 0, w, h, index: 0 },
        { x: w + GAP, y: 0, w, h, index: 1 },
      ],
    };
  }
  if (n === 3) {
    const h = width * 0.95;
    const leftW = (width - GAP) * 0.6;
    const rightW = width - GAP - leftW;
    const rightH = (h - GAP) / 2;
    return {
      height: h,
      tiles: [
        { x: 0, y: 0, w: leftW, h, index: 0 },
        { x: leftW + GAP, y: 0, w: rightW, h: rightH, index: 1 },
        { x: leftW + GAP, y: rightH + GAP, w: rightW, h: rightH, index: 2 },
      ],
    };
  }
  const w = (width - GAP) / 2;
  return {
    height: w * 2 + GAP,
    tiles: [
      { x: 0, y: 0, w, h: w, index: 0 },
      { x: w + GAP, y: 0, w, h: w, index: 1 },
      { x: 0, y: w + GAP, w, h: w, index: 2 },
      { x: w + GAP, y: w + GAP, w, h: w, index: 3 },
    ],
  };
}

/** Borderless, rounded, edge-to-edge photo block. */
function ChatImageGridInner({ images, width, isDarkMode, onPress, onLongPress }: ChatImageGridProps) {
  const { height, tiles } = useMemo(() => layoutImageGrid(images, width), [images, width]);
  const extra = images.length - MAX_TILES;
  const placeholder = isDarkMode ? '#1c1c1e' : '#e5e5ea';

  return (
    <View style={[styles.container, { width, height }]}>
      {tiles.map((t) => {
        const img = images[t.index];
        const busy = img.status === 'queued' || img.status === 'uploading';
        const failed = img.status === 'failed';
        const isMoreTile = extra > 0 && t.index === MAX_TILES - 1;
        return (
          <Pressable accessibilityRole="button"
            key={`${t.index}-${img.uri}`}
            onPress={() => onPress?.(t.index)}
            onLongPress={() => onLongPress?.(t.index)}
            delayLongPress={280}
            style={{
              position: 'absolute',
              left: t.x,
              top: t.y,
              width: t.w,
              height: t.h,
              backgroundColor: placeholder,
            }}
          >
            {img.uri ? (
              <Image source={{ uri: img.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            ) : null}
            {(busy || failed || isMoreTile) && (
              <View
                style={[
                  StyleSheet.absoluteFill,
                  styles.overlay,
                  { backgroundColor: failed ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.38)' },
                ]}
                pointerEvents="none"
              >
                {busy && <ArcSpinner size={26} color="#ffffff" />}
                {failed && <AlertCircle size={26} color="#ff6b6b" />}
                {isMoreTile && !busy && !failed && <Text style={styles.moreText}>+{extra + 1}</Text>}
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

export const ChatImageGrid = React.memo(ChatImageGridInner);

const styles = StyleSheet.create({
  container: {
    borderRadius: RADIUS,
    overflow: 'hidden',
  },
  overlay: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreText: {
    color: '#ffffff',
    fontSize: 26,
    fontWeight: '600',
  },
});
