import React, { useCallback, useEffect } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  Extrapolation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';

/**
 * Pull-to-refresh drawn with the Echo mark: as you pull, the three echo arcs
 * appear one by one from the dot; while loading they pulse outwards like a
 * sound wave. The native spinner is hidden and this bubble takes its place.
 *
 *   const refresh = useLogoRefresh(refreshing);
 *   <View style={{ flex: 1 }}>
 *     <ScrollView onScroll={refresh.onScroll} scrollEventThrottle={16}
 *       refreshControl={<RefreshControl {...refresh.refreshProps} refreshing={refreshing} onRefresh={onRefresh} />} />
 *     {refresh.indicator}
 *   </View>
 */

const MARK = 26;
const BUBBLE = 44;
const PULL_FULL = 80;

const ARCS = [
  { d: 'M450 412 A150 150 0 0 1 450 612', o: 1 },
  { d: 'M550 332 A270 270 0 0 1 550 692', o: 0.72 },
  { d: 'M650 252 A390 390 0 0 1 650 772', o: 0.45 },
];

function Arc({
  i,
  d,
  maxOpacity,
  color,
  pull,
  wave,
  refreshing,
}: {
  i: number;
  d: string;
  maxOpacity: number;
  color: string;
  pull: SharedValue<number>;
  wave: SharedValue<number>;
  refreshing: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    // Pulling: each arc fades in a little further along the pull.
    const start = 18 + i * 16;
    const pulled = interpolate(pull.value, [start, start + 16], [0, 1], Extrapolation.CLAMP);
    // Loading: a pulse travels outwards from the dot through each arc.
    const phase = (wave.value - i * 0.22 + 1) % 1;
    const pulse = 0.25 + 0.75 * Math.max(0, 1 - Math.abs(phase - 0.3) / 0.3);
    const o = refreshing.value ? pulse : pulled;
    return {
      opacity: o * maxOpacity,
      transform: [{ translateX: refreshing.value ? 0 : -3 * (1 - pulled) }],
    };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Svg width={MARK} height={MARK} viewBox="0 0 1024 1024">
        <Path d={d} stroke={color} strokeWidth={70} strokeLinecap="round" fill="none" />
      </Svg>
    </Animated.View>
  );
}

function LogoRefreshIndicator({ pull, refreshing }: { pull: SharedValue<number>; refreshing: boolean }) {
  const { colors, isDarkMode } = useTheme();
  const reduceMotion = useReducedMotion();
  const wave = useSharedValue(0);
  const isRefreshing = useSharedValue(refreshing ? 1 : 0);
  const shown = useSharedValue(refreshing ? 1 : 0);

  useEffect(() => {
    isRefreshing.value = refreshing ? 1 : 0;
    shown.value = refreshing ? withSpring(1, { damping: 16, stiffness: 220 }) : withTiming(0, { duration: 220 });
    if (refreshing && !reduceMotion) {
      wave.value = 0;
      wave.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.linear }), -1, false);
    } else {
      cancelAnimation(wave);
    }
  }, [refreshing, reduceMotion, wave, isRefreshing, shown]);

  const bubbleStyle = useAnimatedStyle(() => {
    const p = interpolate(pull.value, [0, PULL_FULL], [0, 1], Extrapolation.CLAMP);
    const visible = Math.max(p, shown.value);
    const y = Platform.OS === 'ios' ? interpolate(visible, [0, 1], [-BUBBLE, 10]) : interpolate(visible, [0, 1], [-BUBBLE, 12]);
    return {
      opacity: Math.min(1, visible * 1.4),
      transform: [{ translateY: y }, { scale: 0.7 + 0.3 * visible }, { rotate: `${(1 - visible) * -40}deg` }],
    };
  });

  const dotStyle = useAnimatedStyle(() => ({
    transform: [{ scale: isRefreshing.value ? 1 + 0.12 * Math.sin(wave.value * Math.PI * 2) : 1 }],
  }));

  return (
    <View pointerEvents="none" style={styles.host}>
      <Animated.View
        style={[
          styles.bubble,
          { backgroundColor: colors.card, shadowOpacity: isDarkMode ? 0.4 : 0.12 },
          bubbleStyle,
        ]}
        accessibilityElementsHidden
      >
        <View style={{ width: MARK, height: MARK }}>
          <Animated.View style={[StyleSheet.absoluteFill, dotStyle]}>
            <Svg width={MARK} height={MARK} viewBox="0 0 1024 1024">
              <Circle cx="330" cy="512" r="78" fill={colors.blue} />
            </Svg>
          </Animated.View>
          {ARCS.map((a, i) => (
            <Arc
              key={i}
              i={i}
              d={a.d}
              maxOpacity={a.o}
              color={colors.text}
              pull={pull}
              wave={wave}
              refreshing={isRefreshing}
            />
          ))}
        </View>
      </Animated.View>
    </View>
  );
}

export function useLogoRefresh(refreshing: boolean) {
  const pull = useSharedValue(0);

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      pull.value = y < 0 ? -y : 0;
    },
    [pull]
  );

  return {
    onScroll,
    /** Spread into <RefreshControl>: hides the native spinner on both platforms. */
    refreshProps: {
      tintColor: 'transparent',
      colors: ['transparent'],
      progressBackgroundColor: 'transparent',
      progressViewOffset: Platform.OS === 'android' ? -1000 : undefined,
    },
    indicator: <LogoRefreshIndicator pull={pull} refreshing={refreshing} />,
  };
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 20,
  },
  bubble: {
    width: BUBBLE,
    height: BUBBLE,
    borderRadius: BUBBLE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1e1e3c',
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
});
