import React from 'react';
import { Pressable, PressableProps, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface PressableScaleProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  /** Scale while pressed. 1 = no change. */
  scaleTo?: number;
  /** Accepted so call sites can swap in for TouchableOpacity; ignored. */
  activeOpacity?: number;
  children?: React.ReactNode;
}

/**
 * Drop-in replacement for TouchableOpacity that springs down slightly while pressed.
 * Runs entirely on the UI thread (transform only) and is skipped when the system
 * "reduce motion" setting is on.
 */
export function PressableScale({
  style,
  scaleTo = 0.97,
  activeOpacity: _activeOpacity,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: PressableScaleProps) {
  const scale = useSharedValue(1);
  const reduceMotion = useReducedMotion();

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        if (!reduceMotion) scale.value = withSpring(scaleTo, { damping: 18, stiffness: 420, mass: 0.6 });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (!reduceMotion) scale.value = withSpring(1, { damping: 14, stiffness: 320, mass: 0.6 });
        onPressOut?.(e);
      }}
      style={[style, animatedStyle]}
    >
      {children}
    </AnimatedPressable>
  );
}
