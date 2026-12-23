import React, { useCallback, useLayoutEffect, useState } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  SharedValue,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSpring,
  interpolate,
  Extrapolation,
  Easing,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { AlertCircle } from 'lucide-react-native';
import { ArcSpinner } from '../common/ArcSpinner';
import type { GridImage } from './ChatImageGrid';

interface ChatImageStackProps {
  images: GridImage[];
  width: number;
  isDarkMode: boolean;
  onPress?: (index: number) => void;
}

const RADIUS = 18;
const MAX_VISIBLE = 3;
// Resting pose of the card at each depth (0 = top of the deck).
const POSES = [
  { rot: 0, scale: 1, x: 0 },
  { rot: 5, scale: 0.96, x: 7 },
  { rot: -5, scale: 0.92, x: -7 },
];

function StackCard({
  image,
  depth,
  tx,
  width,
  height,
  placeholder,
}: {
  image: GridImage;
  depth: number;
  tx: SharedValue<number>;
  width: number;
  height: number;
  placeholder: string;
}) {
  const style = useAnimatedStyle(() => {
    const p = Math.min(1, Math.abs(tx.value) / (width * 0.6));
    if (depth === 0) {
      return {
        transform: [
          { translateX: tx.value },
          { rotate: `${interpolate(tx.value, [-width, 0, width], [-14, 0, 14], Extrapolation.CLAMP)}deg` },
        ],
      };
    }
    const from = POSES[Math.min(depth, POSES.length - 1)];
    const to = POSES[Math.min(depth - 1, POSES.length - 1)];
    return {
      transform: [
        { translateX: from.x + (to.x - from.x) * p },
        { rotate: `${from.rot + (to.rot - from.rot) * p}deg` },
        { scale: from.scale + (to.scale - from.scale) * p },
      ],
    };
  });

  const busy = image.status === 'queued' || image.status === 'uploading';
  const failed = image.status === 'failed';

  return (
    <Animated.View
      style={[
        styles.card,
        { width, height, backgroundColor: placeholder, zIndex: MAX_VISIBLE - depth },
        style,
      ]}
    >
      {image.uri ? (
        <Image source={{ uri: image.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : null}
      {(busy || failed) && depth === 0 && (
        <View style={[StyleSheet.absoluteFill, styles.overlay]} pointerEvents="none">
          {busy ? <ArcSpinner size={26} color="#ffffff" /> : <AlertCircle size={26} color="#ff6b6b" />}
        </View>
      )}
    </Animated.View>
  );
}

/**
 * iMessage style photo deck: swipe the top card away to reveal the next one, tap to open.
 * The swipe runs on the UI thread; only the index change touches JS.
 */
function ChatImageStackInner({ images, width, isDarkMode, onPress }: ChatImageStackProps) {
  const count = images.length;
  const [index, setIndex] = useState(0);
  const tx = useSharedValue(0);
  const height = Math.round(width * 1.12);
  const placeholder = isDarkMode ? '#1c1c1e' : '#e5e5ea';

  // The new top card is in place only after React commits; reset the drag then, before paint.
  useLayoutEffect(() => {
    tx.value = 0;
  }, [index, tx]);

  const advance = useCallback(
    (dir: 1 | -1) => {
      Haptics.selectionAsync().catch(() => {});
      setIndex((i) => (i + dir + count) % count);
    },
    [count]
  );

  const tap = useCallback(() => onPress?.(index), [onPress, index]);

  const pan = Gesture.Pan()
    .minPointers(1)
    .maxPointers(1)
    .activeOffsetX([-8, 8])
    .failOffsetY([-14, 14])
    .onUpdate((e) => {
      tx.value = e.translationX;
    })
    .onEnd((e) => {
      const flung = Math.abs(e.velocityX) > 650;
      if (Math.abs(e.translationX) > width * 0.28 || flung) {
        const dir: 1 | -1 = e.translationX < 0 ? 1 : -1;
        tx.value = withTiming(
          -dir * width * 1.25,
          { duration: 190, easing: Easing.out(Easing.quad) },
          (finished) => {
            if (finished) scheduleOnRN(advance, dir);
          }
        );
      } else {
        tx.value = withSpring(0, { damping: 18, stiffness: 240 });
      }
    });

  const tapGesture = Gesture.Tap()
    .maxDuration(250)
    .onEnd((_e, success) => {
      if (success) scheduleOnRN(tap);
    });

  const gesture = Gesture.Race(pan, tapGesture);
  const visible = Math.min(count, MAX_VISIBLE);

  return (
    <GestureDetector gesture={gesture}>
      <View style={{ width: width + 16, height: height + 8, paddingHorizontal: 8, paddingTop: 4 }}>
        {Array.from({ length: visible }, (_, depth) => visible - 1 - depth).map((depth) => (
          <StackCard
            key={(index + depth) % count}
            image={images[(index + depth) % count]}
            depth={depth}
            tx={tx}
            width={width}
            height={height}
            placeholder={placeholder}
          />
        ))}
        <View style={styles.counter} pointerEvents="none">
          <Text style={styles.counterText}>
            {index + 1}/{count}
          </Text>
        </View>
      </View>
    </GestureDetector>
  );
}

export const ChatImageStack = React.memo(ChatImageStackInner);

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: 8,
    top: 4,
    borderRadius: RADIUS,
    overflow: 'hidden',
  },
  overlay: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  counter: {
    position: 'absolute',
    right: 18,
    bottom: 14,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  counterText: { color: '#ffffff', fontSize: 12, fontWeight: '600' },
});
