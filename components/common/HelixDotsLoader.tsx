import React, { useEffect } from 'react';
import { View, Text, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

interface HelixDotsLoaderProps {
  /** Color of the first strand of dots. */
  color?: string;
  /** Color of the second strand (defaults to `color`). */
  secondaryColor?: string;
  /** Overall size preset. */
  size?: 'sm' | 'md' | 'lg';
  /** Number of dot columns along the helix. */
  columns?: number;
  /** Duration of one full rotation in ms. */
  duration?: number;
  /** Optional label shown under the helix. */
  label?: string;
  /** Color of the label text. */
  labelColor?: string;
  style?: StyleProp<ViewStyle>;
}

const SIZE_CONFIG = {
  sm: { dotSize: 8, stepX: 14, amplitudeY: 12 },
  md: { dotSize: 12, stepX: 21, amplitudeY: 18 },
  lg: { dotSize: 15, stepX: 26, amplitudeY: 24 },
};

interface HelixDotProps {
  col: number;
  columns: number;
  strand: 0 | 1;
  dotSize: number;
  stepX: number;
  amplitudeY: number;
  dotColor: string;
  progress: SharedValue<number>;
}

function HelixDot({
  col,
  columns,
  strand,
  dotSize,
  stepX,
  amplitudeY,
  dotColor,
  progress,
}: HelixDotProps) {
  const phaseOffset =
    (col / Math.max(1, columns - 1)) * Math.PI * 1.55 + strand * Math.PI;
  const centerOffsetX = (col - (columns - 1) / 2) * stepX;

  const animatedStyle = useAnimatedStyle(() => {
    const angle = progress.value * Math.PI * 2 + phaseOffset;
    const translateY = Math.sin(angle) * amplitudeY;
    // depth in [0, 1]: 0 = far back, 1 = front
    const depth = (Math.cos(angle) + 1) * 0.5;
    const scale = 0.36 + depth * 0.78;
    const opacity = 0.22 + depth * 0.78;

    return {
      opacity,
      zIndex: Math.round(depth * 10),
      transform: [
        { translateX: centerOffsetX },
        { translateY },
        { scale },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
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
 * 3D double-helix sine-wave dot loader built with Reanimated 4 on the UI thread.
 */
export function HelixDotsLoader({
  color = '#171717',
  secondaryColor,
  size = 'lg',
  columns = 7,
  duration = 1450,
  label,
  labelColor = '#5f5f6b',
  style,
}: HelixDotsLoaderProps) {
  const progress = useSharedValue(0);
  const cfg = SIZE_CONFIG[size];

  useEffect(() => {
    progress.value = 0;
    progress.value = withRepeat(
      withTiming(1, {
        duration,
        easing: Easing.linear,
      }),
      -1,
      false
    );
  }, [duration, progress]);

  const stageWidth = (columns - 1) * cfg.stepX + cfg.dotSize * 1.6;
  const stageHeight = cfg.amplitudeY * 2 + cfg.dotSize * 1.6;
  const strandBColor = secondaryColor ?? color;

  const dots: { key: string; col: number; strand: 0 | 1; dotColor: string }[] = [];
  for (let col = 0; col < columns; col++) {
    dots.push({ key: `s0-${col}`, col, strand: 0, dotColor: color });
    dots.push({ key: `s1-${col}`, col, strand: 1, dotColor: strandBColor });
  }

  return (
    <View style={[styles.container, style]}>
      <View style={[styles.stage, { width: stageWidth, height: stageHeight }]}>
        {dots.map((d) => (
          <HelixDot
            key={d.key}
            col={d.col}
            columns={columns}
            strand={d.strand}
            dotSize={cfg.dotSize}
            stepX={cfg.stepX}
            amplitudeY={cfg.amplitudeY}
            dotColor={d.dotColor}
            progress={progress}
          />
        ))}
      </View>
      {label ? (
        <Text style={[styles.label, { color: labelColor }]}>{label}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  label: {
    marginTop: 18,
    fontSize: 13.5,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});
