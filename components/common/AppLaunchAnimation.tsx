import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import { Logo3D } from './Logo3D';

interface AppLaunchAnimationProps {
  onFinish: () => void;
}

const LOGO = 92;

/**
 * Launch screen: the living 3D Echo logo (gentle tilt + echo pulse) settles in
 * the centre of a calm canvas, then everything fades into the app.
 */
export function AppLaunchAnimation({ onFinish }: AppLaunchAnimationProps) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();

  const logoIn = useSharedValue(0);
  const overlay = useSharedValue(1);

  useEffect(() => {
    const t = reduceMotion ? 0 : 1;
    logoIn.value = withTiming(1, { duration: 420 * t + 1, easing: Easing.out(Easing.cubic) });
    overlay.value = withDelay(
      reduceMotion ? 600 : 1900,
      withTiming(0, { duration: 380, easing: Easing.inOut(Easing.cubic) }, (finished) => {
        if (finished) runOnJS(onFinish)();
      })
    );
  }, [reduceMotion, logoIn, overlay, onFinish]);

  const logoStyle = useAnimatedStyle(() => ({
    opacity: logoIn.value,
    transform: [{ scale: 0.9 + 0.1 * logoIn.value }],
  }));

  const overlayStyle = useAnimatedStyle(() => ({
    opacity: overlay.value,
  }));

  return (
    <Animated.View
      style={[styles.overlay, { backgroundColor: colors.background }, overlayStyle]}
      pointerEvents="auto"
      accessibilityLabel="Loading"
    >
      <Animated.View style={logoStyle}>
        <Logo3D size={LOGO} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 100000,
    elevation: 100000,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
