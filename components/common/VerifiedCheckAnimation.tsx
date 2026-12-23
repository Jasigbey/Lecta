import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface VerifiedCheckAnimationProps {
  /** Short completion label rendered below/in the badge pill, e.g. "Verified" or "Complete". */
  label?: 'Verified' | 'Complete' | string;
  /** Circle diameter in dp. Defaults to 74. */
  size?: number;
  /** Primary accent color. Defaults to emerald '#3f9f86'. */
  color?: string;
  /** Whether dark mode is active for pill contrast. */
  isDark?: boolean;
  /** Trigger key to replay animation cleanly. */
  triggerKey?: string | number;
}

const CHECK_PATH = 'M 20 34 L 29 43 L 46 24';
const CHECK_LENGTH = 44;

/**
 * Clean animated SVG verified checkmark with expanding soft halo and crisp status pill.
 */
export function VerifiedCheckAnimation({
  label = 'Verified',
  size = 74,
  color = '#3f9f86',
  isDark = false,
  triggerKey = 'once',
}: VerifiedCheckAnimationProps) {
  const badgeScale = useSharedValue(0.45);
  const checkProgress = useSharedValue(CHECK_LENGTH);
  const haloScale = useSharedValue(0.75);
  const haloOpacity = useSharedValue(0);
  const pillOpacity = useSharedValue(0);
  const pillTranslateY = useSharedValue(8);

  useEffect(() => {
    badgeScale.value = 0.45;
    checkProgress.value = CHECK_LENGTH;
    haloScale.value = 0.75;
    haloOpacity.value = 0;
    pillOpacity.value = 0;
    pillTranslateY.value = 8;

    badgeScale.value = withSpring(1, {
      damping: 13,
      stiffness: 185,
      mass: 0.75,
    });

    checkProgress.value = withDelay(
      140,
      withTiming(0, {
        duration: 380,
        easing: Easing.out(Easing.cubic),
      })
    );

    haloOpacity.value = withSequence(
      withDelay(90, withTiming(0.45, { duration: 180 })),
      withTiming(0, { duration: 520, easing: Easing.out(Easing.quad) })
    );
    haloScale.value = withDelay(
      90,
      withTiming(1.55, { duration: 680, easing: Easing.out(Easing.cubic) })
    );

    pillOpacity.value = withDelay(240, withTiming(1, { duration: 260 }));
    pillTranslateY.value = withDelay(
      240,
      withSpring(0, { damping: 16, stiffness: 180 })
    );
  }, [triggerKey, badgeScale, checkProgress, haloScale, haloOpacity, pillOpacity, pillTranslateY]);

  const badgeStyle = useAnimatedStyle(() => ({
    transform: [{ scale: badgeScale.value }],
  }));

  const haloStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.value,
    transform: [{ scale: haloScale.value }],
  }));

  const pillStyle = useAnimatedStyle(() => ({
    opacity: pillOpacity.value,
    transform: [{ translateY: pillTranslateY.value }],
  }));

  const animatedPathProps = useAnimatedProps(() => ({
    strokeDashoffset: checkProgress.value,
  }));

  const circleBg = isDark ? 'rgba(16, 185, 129, 0.2)' : 'rgba(16, 185, 129, 0.14)';
  const pillBg = isDark ? 'rgba(16, 185, 129, 0.22)' : 'rgba(16, 185, 129, 0.14)';
  const pillText = isDark ? '#6ee7b7' : '#047857';

  return (
    <View style={styles.wrapper}>
      <View style={[styles.stage, { width: size, height: size }]}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.halo,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: color,
            },
            haloStyle,
          ]}
        />
        <Animated.View
          style={[
            styles.circleBadge,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: circleBg,
            },
            badgeStyle,
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 64 64">
            <AnimatedCircle
              cx="32"
              cy="32"
              r="24"
              fill={color}
            />
            <AnimatedPath
              d={CHECK_PATH}
              stroke="#ffffff"
              strokeWidth={4.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
              strokeDasharray={`${CHECK_LENGTH} ${CHECK_LENGTH}`}
              animatedProps={animatedPathProps}
            />
          </Svg>
        </Animated.View>
      </View>

      {label ? (
        <Animated.View style={[styles.pill, { backgroundColor: pillBg }, pillStyle]}>
          <Text style={[styles.pillText, { color: pillText }]}>{label}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  halo: {
    position: 'absolute',
  },
  circleBadge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 999,
  },
  pillText: {
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});
