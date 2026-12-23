import React, { useEffect } from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

interface BubbleDotsLoaderProps {
  /** Dot fill color. Defaults to '#171717'. */
  dotColor?: string;
  /** Bubble background color. */
  bubbleBackgroundColor?: string;
  /** Bubble border color. */
  borderColor?: string;
  /** Dot diameter. */
  dotSize?: number;
  style?: StyleProp<ViewStyle>;
}

function BouncingDot({
  index,
  dotColor,
  dotSize,
  progress,
}: {
  index: number;
  dotColor: string;
  dotSize: number;
  progress: SharedValue<number>;
}) {
  const phase = index * 0.22;

  const animatedStyle = useAnimatedStyle(() => {
    // Staggered 3-dot wave inside [0, 1]
    const localT = (progress.value - phase + 1) % 1;
    // Bounce peak during the first half of each dot's cycle
    const wave = localT < 0.55 ? Math.sin((localT / 0.55) * Math.PI) : 0;
    const translateY = -wave * (dotSize * 0.6);
    const scale = 0.82 + wave * 0.32;
    const opacity = 0.42 + wave * 0.58;
    return {
      opacity,
      transform: [{ translateY }, { scale }],
    };
  });

  return (
    <Animated.View
      style={[
        {
          width: dotSize,
          height: dotSize,
          borderRadius: dotSize / 2,
          backgroundColor: dotColor,
        },
        animatedStyle,
      ]}
    />
  );
}

/**
 * Chat-bubble three-dot typing/loading animation running on the Reanimated UI thread.
 */
export function BubbleDotsLoader({
  dotColor = '#171717',
  bubbleBackgroundColor = '#f4f4f7',
  borderColor = 'rgba(15, 23, 42, 0.08)',
  dotSize = 8,
  style,
}: BubbleDotsLoaderProps) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = 0;
    progress.value = withRepeat(
      withTiming(1, {
        duration: 1150,
        easing: Easing.linear,
      }),
      -1,
      false
    );
  }, [progress]);

  return (
    <View
      style={[
        styles.bubble,
        {
          backgroundColor: bubbleBackgroundColor,
          borderColor,
        },
        style,
      ]}
    >
      <BouncingDot index={0} dotColor={dotColor} dotSize={dotSize} progress={progress} />
      <BouncingDot index={1} dotColor={dotColor} dotSize={dotSize} progress={progress} />
      <BouncingDot index={2} dotColor={dotColor} dotSize={dotSize} progress={progress} />
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 15,
    paddingVertical: 12,
    borderRadius: 18,
    borderBottomLeftRadius: 6,
    borderWidth: 1,
  },
});
