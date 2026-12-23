import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Easing,
  interpolate,
  measure,
  runOnJS,
  runOnUI,
  useAnimatedRef,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { getRecentTouch, TouchPoint } from '../lib/touch-origin';

/**
 * Animates a popup card so it expands out of the control that opened it and
 * collapses back into it on close.
 *
 * - `anchor` wins if given; otherwise the last screen touch is used; with
 *   neither, the card simply scales up from its own centre.
 * - Keep the Modal mounted with `mounted` (not `visible`) so the close
 *   animation can finish before it unmounts.
 *
 *   const pop = usePopFromOrigin(visible, anchor);
 *   <Modal visible={pop.mounted} transparent animationType="none">
 *     <Animated.View style={[backdropStyle, pop.backdropStyle]} />
 *     <Animated.View ref={pop.ref} onLayout={pop.onLayout} style={[card, pop.cardStyle]} />
 */
export function usePopFromOrigin(visible: boolean, anchor?: TouchPoint | null) {
  const reduceMotion = useReducedMotion();
  const ref = useAnimatedRef<any>();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);
  const measured = useSharedValue(0);
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const origin = useRef<TouchPoint | null>(null);
  const opening = useRef(false);

  useEffect(() => {
    if (visible) {
      origin.current = anchor ?? getRecentTouch();
      measured.value = 0;
      progress.value = 0;
      opening.current = true;
      setMounted(true);
    } else if (mounted) {
      opening.current = false;
      progress.value = withTiming(
        0,
        { duration: reduceMotion ? 120 : 190, easing: Easing.in(Easing.cubic) },
        (finished) => {
          if (finished) runOnJS(setMounted)(false);
        }
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const startOpen = useCallback(
    (offsetX: number, offsetY: number) => {
      dx.value = offsetX;
      dy.value = offsetY;
      measured.value = 1;
      progress.value = reduceMotion
        ? withTiming(1, { duration: 140 })
        : withSpring(1, { damping: 22, stiffness: 260, mass: 0.85 });
    },
    [dx, dy, measured, progress, reduceMotion]
  );

  /** Measure the card's resting frame, then launch it from the origin point. */
  const onLayout = useCallback(() => {
    if (!opening.current) return;
    opening.current = false;
    const o = origin.current;
    if (!o) {
      startOpen(0, 0);
      return;
    }
    runOnUI(() => {
      'worklet';
      const m = measure(ref);
      if (!m) {
        runOnJS(startOpen)(0, 0);
        return;
      }
      runOnJS(startOpen)(o.x - (m.pageX + m.width / 2), o.y - (m.pageY + m.height / 2));
    })();
  }, [ref, startOpen]);

  const cardStyle = useAnimatedStyle(() => {
    if (!measured.value) return { opacity: 0 };
    const p = progress.value;
    return {
      opacity: interpolate(p, [0, 0.25, 1], [0, 1, 1]),
      transform: [
        { translateX: dx.value * (1 - p) },
        { translateY: dy.value * (1 - p) },
        { scale: interpolate(p, [0, 1], [0.08, 1]) },
      ],
    };
  });

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, progress.value)),
  }));

  return { mounted, ref, onLayout, cardStyle, backdropStyle };
}
