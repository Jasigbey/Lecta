import React, { useEffect, useId } from 'react';
import { StyleProp, StyleSheet, ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';

/**
 * The 3D Echo mark, no container: a glossy blue sphere sending out three echo
 * arcs. Optionally alive ("4D"): it slowly tilts in space, the arcs pulse
 * outwards in turn and the sphere breathes. Arcs are graphite on light
 * backgrounds and silver on dark ones (matching assets/App_Logo*.png).
 */

const ARC_PATHS = [
  'M450 412 A150 150 0 0 1 450 612',
  'M550 332 A270 270 0 0 1 550 692',
  'M650 252 A390 390 0 0 1 650 772',
];

const TUBES = {
  // Graphite arcs for light backgrounds
  light: { grads: [['#4a4a54', '#111114'], ['#7a7a86', '#3a3a42'], ['#b4b4bd', '#7a7a86']], hl: [0.35, 0.22, 0.15], shadow: 0.18 },
  // Silver arcs for dark backgrounds
  dark: { grads: [['#ffffff', '#c9c9d2'], ['#e4e4ea', '#9a9aa6'], ['#b4b4bd', '#6b6b76']], hl: [0.7, 0.42, 0.28], shadow: 0.55 },
};

// The mark is drawn in a 1024 space; this view box crops tightly around it
// (centre ≈ 520,512, scaled ×1.62) so it fills the component's box.
const VB = { x: 204, y: 196, s: 632 };
const VIEWBOX = `${VB.x} ${VB.y} ${VB.s} ${VB.s}`;

export interface Logo3DProps {
  size?: number;
  /** Tilt + echo pulse. Off → a still 3D mark. */
  animated?: boolean;
  /** Soft shadow under the mark. */
  shadow?: boolean;
  /** Force arc colours; defaults to the current theme. */
  tone?: 'auto' | 'light' | 'dark';
  style?: StyleProp<ViewStyle>;
}

function ArcLayer({
  id,
  i,
  size,
  wave,
  animated,
  grad,
  hl,
}: {
  id: string;
  i: number;
  size: number;
  wave: SharedValue<number>;
  animated: boolean;
  grad: string[];
  hl: number;
}) {
  const style = useAnimatedStyle(() => {
    if (!animated) return { opacity: 1 };
    const phase = (wave.value - i * 0.16 + 1) % 1;
    return { opacity: 0.45 + 0.55 * Math.max(0, 1 - Math.abs(phase - 0.3) / 0.32) };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      <Svg width={size} height={size} viewBox={VIEWBOX}>
        <Defs>
          <LinearGradient id={`${id}t${i}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={grad[0]} />
            <Stop offset="1" stopColor={grad[1]} />
          </LinearGradient>
        </Defs>
        <Path d={ARC_PATHS[i]} stroke={`url(#${id}t${i})`} strokeWidth={56} strokeLinecap="round" fill="none" />
        <Path
          d={ARC_PATHS[i]}
          stroke="#ffffff"
          strokeOpacity={hl}
          strokeWidth={12}
          strokeLinecap="round"
          fill="none"
          transform="translate(-8 -10)"
        />
      </Svg>
    </Animated.View>
  );
}

export function Logo3D({ size = 96, animated = true, shadow = true, tone = 'auto', style }: Logo3DProps) {
  const { isDarkMode } = useTheme();
  const rawId = useId();
  const id = `l3d${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const reduceMotion = useReducedMotion();
  const live = animated && !reduceMotion;
  const palette = TUBES[tone === 'auto' ? (isDarkMode ? 'dark' : 'light') : tone];

  const tilt = useSharedValue(0);
  const wave = useSharedValue(0);

  useEffect(() => {
    if (!live) {
      cancelAnimation(tilt);
      cancelAnimation(wave);
      tilt.value = 0;
      return;
    }
    tilt.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 3000, easing: Easing.inOut(Easing.sin) }),
        withTiming(-1, { duration: 3000, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    wave.value = withRepeat(withTiming(1, { duration: 1800, easing: Easing.linear }), -1, false);
    return () => {
      cancelAnimation(tilt);
      cancelAnimation(wave);
    };
  }, [live, tilt, wave]);

  const tiltStyle = useAnimatedStyle(() => ({
    transform: [
      { perspective: 700 },
      { rotateY: `${tilt.value * 18}deg` },
      { rotateX: `${tilt.value * -6 + 2}deg` },
    ],
  }));

  const orbStyle = useAnimatedStyle(() => {
    if (!live) return { transform: [{ scale: 1 }] };
    const phase = wave.value % 1;
    return { transform: [{ scale: 1 + 0.08 * Math.max(0, 1 - Math.abs(phase - 0.25) / 0.25) }] };
  });

  // The sphere sits in its own small box so it scales around its own centre.
  const unit = size / VB.s;
  const orbBox = 180 * unit;
  const orbLeft = (330 - 90 - VB.x) * unit;
  const orbTop = (512 - 90 - VB.y) * unit;

  return (
    <Animated.View
      style={[
        { width: size, height: size },
        shadow && styles.shadow,
        shadow && { shadowRadius: size * 0.08, shadowOffset: { width: 0, height: size * 0.05 } },
        tiltStyle,
        style,
      ]}
      accessibilityRole="image"
      accessibilityLabel="Echo"
    >
      {/* Depth: soft drop shadows under the arcs and sphere */}
      <Svg width={size} height={size} viewBox={VIEWBOX} style={StyleSheet.absoluteFill}>
        {ARC_PATHS.map((d, i) => (
          <Path
            key={i}
            d={d}
            stroke="#000000"
            strokeOpacity={palette.shadow}
            strokeWidth={56}
            strokeLinecap="round"
            fill="none"
            transform="translate(0 16)"
          />
        ))}
        <Circle cx={330} cy={528} r={66} fill="#0b1f66" fillOpacity={0.55} />
      </Svg>

      {/* Echo arcs */}
      {ARC_PATHS.map((_, i) => (
        <ArcLayer
          key={i}
          id={id}
          i={i}
          size={size}
          wave={wave}
          animated={live}
          grad={palette.grads[i]}
          hl={palette.hl[i]}
        />
      ))}

      {/* Glossy sphere */}
      <Animated.View
        style={[{ position: 'absolute', left: orbLeft, top: orbTop, width: orbBox, height: orbBox }, orbStyle]}
        pointerEvents="none"
      >
        <Svg width={orbBox} height={orbBox} viewBox="240 422 180 180">
          <Defs>
            <RadialGradient id={`${id}orb`} cx="0.36" cy="0.3" r="0.75">
              <Stop offset="0" stopColor="#a9c2ff" />
              <Stop offset="0.35" stopColor="#4a7cff" />
              <Stop offset="0.8" stopColor="#2050d8" />
              <Stop offset="1" stopColor="#10308f" />
            </RadialGradient>
          </Defs>
          <Circle cx={330} cy={512} r={66} fill={`url(#${id}orb)`} />
          <Ellipse cx={308} cy={484} rx={24} ry={15} fill="#ffffff" fillOpacity={0.75} />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shadow: {
    shadowColor: '#141432',
    shadowOpacity: 0.18,
  },
});

/** Convenience: the still 3D mark. */
export function Logo3DStatic(props: Omit<Logo3DProps, 'animated'>) {
  return <Logo3D {...props} animated={false} />;
}

export default Logo3D;
