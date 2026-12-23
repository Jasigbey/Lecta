import React, { useEffect, useRef } from 'react';
import { View, Text, Animated, StyleSheet } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface CircularDownloadProgressProps {
  /** Normalized progress in [0, 1]. */
  progress: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  backgroundColor?: string;
  textColor?: string;
  showPercent?: boolean;
}

/**
 * Live round circular progress button badge used during document downloads.
 */
export function CircularDownloadProgress({
  progress,
  size = 30,
  strokeWidth,
  color = '#171717',
  trackColor = 'rgba(148, 163, 184, 0.28)',
  backgroundColor = 'transparent',
  textColor,
  showPercent = true,
}: CircularDownloadProgressProps) {
  const clamped = Math.max(0.04, Math.min(1, Number.isFinite(progress) ? progress : 0.04));
  const resolvedStroke = strokeWidth ?? (size >= 34 ? 3 : size >= 26 ? 2.6 : 2.2);
  const center = size / 2;
  const radius = Math.max(2, (size - resolvedStroke) / 2);
  const circumference = 2 * Math.PI * radius;

  const animValue = useRef(new Animated.Value(clamped)).current;

  useEffect(() => {
    Animated.timing(animValue, {
      toValue: clamped,
      duration: 140,
      useNativeDriver: false,
    }).start();
  }, [clamped, animValue]);

  const strokeDashoffset = animValue.interpolate({
    inputRange: [0, 1],
    outputRange: [circumference, 0],
  });

  const percent = Math.min(100, Math.max(0, Math.round(clamped * 100)));
  const resolvedTextColor = textColor ?? color;
  const labelText = size < 34 && percent === 100 ? '100' : `${percent}%`;
  const fontSize = size >= 36 ? 9.5 : size >= 30 ? 8 : 7;

  return (
    <View
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor,
        },
      ]}
    >
      <Svg width={size} height={size}>
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={trackColor}
          strokeWidth={resolvedStroke}
          fill="none"
        />
        <AnimatedCircle
          cx={center}
          cy={center}
          r={radius}
          stroke={color}
          strokeWidth={resolvedStroke}
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          fill="none"
          rotation={-90}
          origin={`${center}, ${center}`}
        />
      </Svg>

      <View style={styles.centerContent} pointerEvents="none">
        {size >= 26 && showPercent ? (
          <Text
            style={[
              styles.percentText,
              {
                color: resolvedTextColor,
                fontSize,
              },
            ]}
            numberOfLines={1}
          >
            {labelText}
          </Text>
        ) : (
          <View
            style={{
              width: Math.max(5, Math.round(size * 0.28)),
              height: Math.max(5, Math.round(size * 0.28)),
              borderRadius: 1.5,
              backgroundColor: resolvedTextColor,
            }}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  centerContent: {
    position: 'absolute',
    inset: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  percentText: {
    fontWeight: '600',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
});
