import React, { useCallback } from 'react';
import {
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  ViewStyle,
  GestureResponderEvent,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';

interface HeaderButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  style?: StyleProp<ViewStyle>;
  /** Layout style for the outer touch target (e.g. maxWidth) when it must differ from the visual style. */
  wrapperStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  /** Kept so this is a drop-in for TouchableOpacity call sites; the press effect replaces it. */
  activeOpacity?: number;
}

/**
 * Telegram style press feedback for round header buttons: a soft rounded highlight blooms behind
 * the icon while the button swells up with a springy overshoot, then wobbles back on release.
 * Runs entirely on the UI thread.
 */
export function HeaderButton({ style, wrapperStyle, children, activeOpacity: _ignored, onPressIn, onPressOut, ...rest }: HeaderButtonProps) {
  const { isDarkMode } = useTheme();
  const pressed = useSharedValue(0);

  const containerStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + pressed.value * 0.1 }],
  }));
  const highlightStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, pressed.value)) }));

  const handleIn = useCallback(
    (e: GestureResponderEvent) => {
      pressed.value = withSpring(1, { damping: 14, stiffness: 900, mass: 0.5 });
      onPressIn?.(e);
    },
    [pressed, onPressIn]
  );
  const handleOut = useCallback(
    (e: GestureResponderEvent) => {
      // Low damping = visible overshoot and wobble before settling (the bouncy glass feel).
      pressed.value = withSpring(0, { damping: 9, stiffness: 700, mass: 0.5 });
      onPressOut?.(e);
    },
    [pressed, onPressOut]
  );

  const flat = StyleSheet.flatten(style) || {};
  // The highlight follows the button's own rounding (fully round when none is set).
  const radius = typeof flat.borderRadius === 'number' ? flat.borderRadius : 999;

  return (
    <Pressable
      accessibilityRole="button"
      {...rest}
      style={wrapperStyle}
      onPressIn={handleIn}
      onPressOut={handleOut}
      hitSlop={rest.hitSlop ?? 6}
      unstable_pressDelay={0}
    >
      <Animated.View style={[style, containerStyle, { overflow: 'hidden' }]}>
        {children}
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: radius,
              backgroundColor: isDarkMode ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.12)',
            },
            highlightStyle,
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}
