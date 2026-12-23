import React, { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

interface ThemeToggleSwitchProps {
  value: boolean;
  onValueChange: () => void;
}

const TRACK_WIDTH = 64;
const TRACK_HEIGHT = 34;
const TRACK_PADDING = 4;
const THUMB_SIZE = 26;
const TRAVEL_X = TRACK_WIDTH - TRACK_PADDING * 2 - THUMB_SIZE;

/**
 * Animated Day/Night theme pill switch matching sky-blue Sun (light) and charcoal Moon+Stars (dark).
 */
export function ThemeToggleSwitch({ value, onValueChange }: ThemeToggleSwitchProps) {
  const progress = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    progress.value = withSpring(value ? 1 : 0, {
      damping: 16,
      stiffness: 180,
      mass: 0.85,
    });
  }, [value, progress]);

  const trackAnimatedStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      ['#d4d4d4', '#262626']
    ),
  }));

  const thumbAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: progress.value * TRAVEL_X,
      },
      {
        scale: interpolate(progress.value, [0, 0.5, 1], [1, 0.94, 1]),
      },
    ],
  }));

  const sunAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.45, 1], [1, 0.15, 0]),
    transform: [
      { scale: interpolate(progress.value, [0, 1], [1, 0.55]) },
      { rotate: `${interpolate(progress.value, [0, 1], [0, 65])}deg` },
    ],
  }));

  const moonAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.55, 1], [0, 0.15, 1]),
    transform: [
      { scale: interpolate(progress.value, [0, 1], [0.55, 1]) },
      { rotate: `${interpolate(progress.value, [0, 1], [-35, 0])}deg` },
    ],
  }));

  const handlePress = () => {
    // Immediate visual spring feedback synced with theme change
    progress.value = withTiming(value ? 0 : 1, {
      duration: 280,
      easing: Easing.out(Easing.cubic),
    });
    onValueChange();
  };

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="switch"
      accessibilityLabel="Dark Mode"
      accessibilityState={{ checked: value }}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
    >
      <Animated.View style={[styles.track, trackAnimatedStyle]}>
        {/* Left side: Moon + Stars (visible in Dark Mode) */}
        <Animated.View style={[styles.iconSlotLeft, moonAnimatedStyle]} pointerEvents="none">
          <Svg width={20} height={20} viewBox="0 0 24 24">
            {/* Crescent moon */}
            <Path
              fill="#e5e5e5"
              d="M11.6 5.4A7.4 7.4 0 1 0 17.5 16.2A6.8 6.8 0 0 1 11.6 5.4Z"
            />
            {/* Larger star */}
            <Path
              fill="#e5e5e5"
              d="M16.2 4.2l.65 1.32 1.46.21-1.05 1.03.25 1.45-1.31-.69-1.31.69.25-1.45-1.05-1.03 1.46-.21.65-1.32Z"
            />
            {/* Smaller star */}
            <Path
              fill="#e5e5e5"
              d="M19.8 8.3l.45.92 1.01.15-.73.71.17 1-.9-.48-.9.48.17-1-.73-.71 1.01-.15.45-.92Z"
            />
          </Svg>
        </Animated.View>

        {/* Right side: Sun (visible in Light Mode) */}
        <Animated.View style={[styles.iconSlotRight, sunAnimatedStyle]} pointerEvents="none">
          <Svg width={20} height={20} viewBox="0 0 24 24">
            <Circle cx="12" cy="12" r="4.6" fill="#e5e5e5" />
            <Path
              stroke="#e5e5e5"
              strokeWidth="2.1"
              strokeLinecap="round"
              d="M12 2.4V4.6M12 19.4V21.6M2.4 12H4.6M19.4 12H21.6M5.2 5.2L6.75 6.75M17.25 17.25L18.8 18.8M18.8 5.2L17.25 6.75M6.75 17.25L5.2 18.8"
            />
          </Svg>
        </Animated.View>

        {/* Sliding White Circular Thumb */}
        <Animated.View style={[styles.thumb, thumbAnimatedStyle]} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    padding: TRACK_PADDING,
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  iconSlotLeft: {
    position: 'absolute',
    left: 7,
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconSlotRight: {
    position: 'absolute',
    right: 7,
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: '#ffffff',
    zIndex: 2,
    shadowColor: '#000000',
    shadowOpacity: 0.14,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
});
