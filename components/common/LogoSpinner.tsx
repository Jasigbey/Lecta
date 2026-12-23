import React, { useEffect } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';

/**
 * The app's loading indicator, drawn from the Echo mark: a dot that sends
 * three arcs pulsing outwards like a sound wave. Drop-in for ActivityIndicator
 * (accepts size 'small' | 'large' | number and color).
 */

const ARCS = [
  { d: 'M450 412 A150 150 0 0 1 450 612', o: 1 },
  { d: 'M550 332 A270 270 0 0 1 550 692', o: 0.72 },
  { d: 'M650 252 A390 390 0 0 1 650 772', o: 0.45 },
];

export interface LogoSpinnerProps {
  size?: number | 'small' | 'large';
  /** Arc colour. Defaults to the theme text colour. */
  color?: string;
  /** Dot colour. Defaults to the brand blue. */
  dotColor?: string;
  style?: StyleProp<ViewStyle>;
  /** Accepted for ActivityIndicator compatibility. */
  animating?: boolean;
  hidesWhenStopped?: boolean;
  accessibilityLabel?: string;
}

function Arc({ i, d, max, color, size, wave }: { i: number; d: string; max: number; color: string; size: number; wave: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const phase = (wave.value - i * 0.22 + 1) % 1;
    const pulse = 0.22 + 0.78 * Math.max(0, 1 - Math.abs(phase - 0.3) / 0.3);
    return { opacity: pulse * max };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Svg width={size} height={size} viewBox="0 0 1024 1024">
        <Path d={d} stroke={color} strokeWidth={size < 24 ? 84 : 70} strokeLinecap="round" fill="none" />
      </Svg>
    </Animated.View>
  );
}

export function LogoSpinner({
  size = 'small',
  color,
  dotColor,
  style,
  animating = true,
  hidesWhenStopped = true,
  accessibilityLabel = 'Loading',
}: LogoSpinnerProps) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const px = typeof size === 'number' ? size : size === 'large' ? 40 : 24;
  const wave = useSharedValue(0.3);

  useEffect(() => {
    if (!animating) {
      cancelAnimation(wave);
      return;
    }
    wave.value = 0;
    wave.value = withRepeat(
      withTiming(1, { duration: reduceMotion ? 2400 : 1100, easing: Easing.linear }),
      -1,
      false
    );
    return () => cancelAnimation(wave);
  }, [animating, reduceMotion, wave]);

  const dotStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + 0.12 * Math.sin(wave.value * Math.PI * 2) }],
  }));

  if (!animating && hidesWhenStopped) return null;

  const arcColor = color ?? colors.text;
  return (
    <View
      style={[{ width: px, height: px }, style]}
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
    >
      <Animated.View style={[StyleSheet.absoluteFill, dotStyle]}>
        <Svg width={px} height={px} viewBox="0 0 1024 1024">
          <Circle cx="330" cy="512" r="80" fill={dotColor ?? colors.blue} />
        </Svg>
      </Animated.View>
      {ARCS.map((a, i) => (
        <Arc key={i} i={i} d={a.d} max={a.o} color={arcColor} size={px} wave={wave} />
      ))}
    </View>
  );
}
