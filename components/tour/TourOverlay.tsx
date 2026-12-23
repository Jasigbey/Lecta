import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Reanimated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTour } from '../../context/TourContext';
import { useTheme } from '../../context/ThemeContext';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const PAD = 8;
const CARD_GAP = 14;

const measure = (node: any) =>
  new Promise<Rect | null>((resolve) => {
    if (!node?.measureInWindow) return resolve(null);
    node.measureInWindow((x: number, y: number, w: number, h: number) => {
      resolve(w > 0 && h > 0 ? { x, y, w, h } : null);
    });
  });

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Spotlight overlay for the guided tour. Mount once near the app root. */
export function TourOverlay() {
  const { active, steps, index, next, back, finish, getTarget } = useTour();
  const { colors, isDarkMode } = useTheme();
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [rect, setRect] = useState<Rect | null>(null);
  const [ready, setReady] = useState(false);
  const direction = useRef<1 | -1>(1);
  const step = steps[index];

  // The explanation card grows out of the highlighted control and shrinks back
  // into it before the tour moves on.
  const reduceMotion = useReducedMotion();
  const pop = useSharedValue(0);
  const offX = useSharedValue(0);
  const offY = useSharedValue(0);
  const poppedFor = useRef(-1);
  const leaving = useRef(false);

  const cardAnim = useAnimatedStyle(() => ({
    opacity: interpolate(pop.value, [0, 0.35], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateX: offX.value * (1 - pop.value) },
      { translateY: offY.value * (1 - pop.value) },
      { scale: 0.08 + 0.92 * pop.value },
    ],
  }));

  // Resolve (and if needed scroll to) the current step's target.
  useEffect(() => {
    if (!active || !step) return;
    let cancelled = false;
    setReady(false);
    pop.value = 0;
    poppedFor.current = -1;
    leaving.current = false;
    (async () => {
      if (!step.target) {
        setRect(null);
        setReady(true);
        return;
      }
      const t = getTarget(step.target);
      let r = t ? await measure(t.node) : null;
      const offscreen = (rr: Rect) => rr.y < insets.top + 40 || rr.y + rr.h > H - 250;
      if (r && t?.scroll?.ref.current && offscreen(r)) {
        t.scroll.ref.current.scrollTo({ y: Math.max(0, t.scroll.offset.current + r.y - H * 0.28), animated: true });
        await wait(420);
        r = await measure(t.node);
      }
      if (cancelled) return;
      if (!r) {
        // Target isn't on screen: skip optional steps in the direction of travel.
        if (step.optional) {
          if (direction.current === 1) next();
          else if (index > 0) back();
          else next();
          return;
        }
        setRect(null);
      } else {
        setRect(r);
      }
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [active, index, step, getTarget, H, insets.top, next, back, pop]);

  if (!active || !step) return null;

  const hole = rect
    ? {
        x: Math.max(6, rect.x - PAD),
        y: rect.y - PAD,
        w: Math.min(W - 12, rect.w + PAD * 2),
        h: rect.h + PAD * 2,
      }
    : null;
  const radius = hole ? Math.min(26, hole.h / 2) : 0;

  const dimPath = hole
    ? `M0 0H${W}V${H}H0Z M${hole.x + radius} ${hole.y}H${hole.x + hole.w - radius}A${radius} ${radius} 0 0 1 ${hole.x + hole.w} ${hole.y + radius}V${hole.y + hole.h - radius}A${radius} ${radius} 0 0 1 ${hole.x + hole.w - radius} ${hole.y + hole.h}H${hole.x + radius}A${radius} ${radius} 0 0 1 ${hole.x} ${hole.y + hole.h - radius}V${hole.y + radius}A${radius} ${radius} 0 0 1 ${hole.x + radius} ${hole.y}Z`
    : `M0 0H${W}V${H}H0Z`;

  // Card goes on whichever side of the spotlight has more room.
  const placeAbove = hole ? hole.y + hole.h / 2 > H / 2 : false;
  const cardPos = hole
    ? placeAbove
      ? { bottom: H - hole.y + CARD_GAP }
      : { top: hole.y + hole.h + CARD_GAP }
    : { top: H * 0.34 };

  const isLast = index === steps.length - 1;

  /** Shrink the card back into its button, then run the step change. */
  const leave = (action: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    pop.value = withTiming(0, { duration: reduceMotion ? 90 : 180, easing: Easing.in(Easing.cubic) }, (done) => {
      if (done) runOnJS(action)();
    });
  };
  const goNext = () => {
    direction.current = 1;
    leave(isLast ? finish : next);
  };
  const goBack = () => {
    direction.current = -1;
    leave(back);
  };
  const skip = () => leave(finish);

  /** Once the card has its size and place, launch it from the spotlight's centre. */
  const onCardLayout = (e: any) => {
    if (poppedFor.current === index) return;
    poppedFor.current = index;
    const { x, y, width, height } = e.nativeEvent.layout;
    const originX = hole ? hole.x + hole.w / 2 : x + width / 2;
    const originY = hole ? hole.y + hole.h / 2 : y + height / 2 + 60;
    offX.value = originX - (x + width / 2);
    offY.value = originY - (y + height / 2);
    pop.value = reduceMotion
      ? withTiming(1, { duration: 150 })
      : withSpring(1, { damping: 18, stiffness: 210, mass: 0.85 });
  };

  return (
    <Modal visible transparent statusBarTranslucent animationType="fade" onRequestClose={skip}>
      <Pressable style={StyleSheet.absoluteFill} onPress={goNext} accessibilityLabel="Next tip">
        <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
          <Path d={dimPath} fill={isDarkMode ? 'rgba(0,0,0,0.72)' : 'rgba(15,15,30,0.58)'} fillRule="evenodd" />
        </Svg>
        {hole && ready && (
          <View
            pointerEvents="none"
            style={[
              styles.ring,
              { left: hole.x, top: hole.y, width: hole.w, height: hole.h, borderRadius: radius },
            ]}
          />
        )}
      </Pressable>

      {ready && (
        <Reanimated.View
          key={index}
          onLayout={onCardLayout}
          style={[styles.card, { backgroundColor: colors.card }, cardPos, cardAnim]}
        >
          <Text style={[styles.counter, { color: colors.textMuted }]}>
            {index + 1} of {steps.length}
          </Text>
          <Text style={[styles.title, { color: colors.text }]}>{step.title}</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>{step.body}</Text>

          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={skip} hitSlop={10}>
              <Text style={[styles.skip, { color: colors.textMuted }]}>Skip tour</Text>
            </Pressable>
            <View style={styles.actionsRight}>
              {index > 0 && (
                <Pressable accessibilityRole="button" onPress={goBack} hitSlop={10} style={styles.backBtn}>
                  <Text style={[styles.backText, { color: colors.text }]}>Back</Text>
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                onPress={goNext}
                style={[styles.nextBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={[styles.nextText, { color: colors.onPrimary }]}>{isLast ? 'Done' : 'Next'}</Text>
              </Pressable>
            </View>
          </View>
        </Reanimated.View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  ring: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  card: {
    position: 'absolute',
    left: 20,
    right: 20,
    borderRadius: 26,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  counter: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 6,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  body: {
    fontSize: 15.5,
    lineHeight: 22,
    marginTop: 6,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
  },
  actionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  skip: {
    fontSize: 14.5,
    fontWeight: '500',
  },
  backBtn: {},
  backText: {
    fontSize: 15,
    fontWeight: '600',
  },
  nextBtn: {
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 999,
  },
  nextText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
