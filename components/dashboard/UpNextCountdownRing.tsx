import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedReaction,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export type UpNextRingState =
  | { kind: 'upcoming'; minutesUntil: number }
  | { kind: 'live'; minutesLeft: number; progress: number }
  | { kind: 'later'; dayLabel: string };

interface Props {
  state: UpNextRingState;
  size?: number;
  strokeWidth?: number;
  /** Foreground (arc + numbers). Defaults to white for dark cards. */
  color?: string;
  /** Arc color. Defaults to `color`. */
  arcColor?: string;
  /** Track behind the arc. */
  mutedColor?: string;
}

// Countdown window: the ring fills up over the last 2 hours before a class.
const COUNTDOWN_WINDOW_MIN = 120;
const SWEEP_MS = 900;

/**
 * Circular countdown shown on the dashboard's "Up next" lecture row.
 * The arc sweeps in and the number counts up when it first appears,
 * then eases smoothly as the minutes tick down.
 */
export function UpNextCountdownRing({
  state,
  size = 58,
  strokeWidth = 5,
  color = '#ffffff',
  arcColor,
  mutedColor = 'rgba(255,255,255,0.22)',
}: Props) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;
  const reduceMotion = useReducedMotion();

  let progress = 0;
  let target = 0;
  if (state.kind === 'upcoming') {
    target = Math.max(0, Math.round(state.minutesUntil));
    progress = 1 - Math.min(target, COUNTDOWN_WINDOW_MIN) / COUNTDOWN_WINDOW_MIN;
  } else if (state.kind === 'live') {
    target = Math.max(0, Math.round(state.minutesLeft));
    progress = Math.min(1, Math.max(0, state.progress));
  }

  const progressSv = useSharedValue(0);
  const numberSv = useSharedValue(0);
  const [shown, setShown] = useState(reduceMotion ? target : 0);

  useEffect(() => {
    const duration = reduceMotion ? 0 : SWEEP_MS;
    const easing = Easing.out(Easing.cubic);
    progressSv.value = withTiming(progress, { duration, easing });
    numberSv.value = withTiming(target, { duration, easing });
  }, [progress, target, reduceMotion, progressSv, numberSv]);

  // Only touch React state when the displayed integer actually changes.
  useAnimatedReaction(
    () => Math.round(numberSv.value),
    (value, previous) => {
      if (value !== previous) runOnJS(setShown)(value);
    }
  );

  const arcProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - progressSv.value),
  }));

  let value = '';
  let unit = '';
  if (state.kind === 'upcoming') {
    if (shown < 60) {
      value = `${shown}`;
      unit = 'min';
    } else {
      const h = Math.floor(shown / 60);
      const rem = shown % 60;
      value = `${h}h`;
      unit = rem > 0 ? `${rem}m` : 'hrs';
    }
  } else if (state.kind === 'live') {
    value = `${shown}`;
    unit = 'min left';
  } else {
    value = state.dayLabel;
    unit = 'next';
  }

  const isLater = state.kind === 'later';

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={mutedColor}
          strokeWidth={strokeWidth}
          fill="none"
        />
        {!isLater && (
          <AnimatedCircle
            cx={center}
            cy={center}
            r={radius}
            stroke={arcColor ?? color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${circumference} ${circumference}`}
            animatedProps={arcProps}
            fill="none"
            transform={`rotate(-90 ${center} ${center})`}
          />
        )}
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
        <Text style={[styles.value, isLater && styles.valueSmall, { color }]} numberOfLines={1}>
          {value}
        </Text>
        <Text style={[styles.unit, { color, opacity: 0.75 }]} numberOfLines={1}>
          {unit}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: {
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 18,
  },
  valueSmall: {
    fontSize: 12,
    letterSpacing: 0.5,
    lineHeight: 14,
  },
  unit: {
    fontSize: 8,
    fontWeight: '700',
    letterSpacing: 0.3,
    marginTop: 1,
  },
});
