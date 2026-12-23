import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { Camera, FileText, Image as ImageIcon, Plus } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { PopoverAnchor } from '../common/GlassActionModal';
import { useTheme } from '../../context/ThemeContext';

interface AttachmentMenuModalProps {
  visible: boolean;
  /** Centre of the composer's + button (window coordinates). */
  anchor?: PopoverAnchor | null;
  onClose: () => void;
  onPickCamera: () => void;
  onPickGallery: () => void;
  onPickDocument: () => void;
  colors?: any;
}

const PLUS = 34; // composer + button size
const BTN = 52; // option button size
const GAP = 14;
const STAGGER = 0.14;
// Option buttons are white-dominant black & white in both themes.
const WHITE = '#ffffff';
const INK = '#0a0a0a';

/**
 * Attachment speed-dial: the composer's + turns into an X while Camera,
 * Photos and Documents rise above it as round buttons, one after another.
 */
export function AttachmentMenuModal({
  visible,
  anchor,
  onClose,
  onPickCamera,
  onPickGallery,
  onPickDocument,
}: AttachmentMenuModalProps) {
  const { colors } = useTheme();
  const { width: W, height: H } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.value = 0;
      progress.value = reduceMotion
        ? withTiming(1, { duration: 160 })
        : withSpring(1, { damping: 17, stiffness: 190, mass: 0.9 });
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } else if (mounted) {
      progress.value = withTiming(0, { duration: 210, easing: Easing.in(Easing.cubic) }, (done) => {
        if (done) runOnJS(setMounted)(false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Where the + button sits (falls back to the bottom-left corner of the composer).
  const cx = anchor?.x ?? 32;
  const cy = anchor?.y ?? H - 60;


  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0, 1], Extrapolation.CLAMP),
  }));
  const fabStyle = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${interpolate(progress.value, [0, 1], [0, 45])}deg` },
      { scale: interpolate(progress.value, [0, 0.5, 1], [1, 1.12, 1.08], Extrapolation.CLAMP) },
    ],
  }));

  if (!mounted) return null;

  const options = [
    { key: 'camera', label: 'Camera', icon: Camera, onPress: onPickCamera },
    { key: 'photos', label: 'Photos', icon: ImageIcon, onPress: onPickGallery },
    { key: 'docs', label: 'Documents', icon: FileText, onPress: onPickDocument },
  ];

  const pick = (fn: () => void) => {
    Haptics.selectionAsync().catch(() => {});
    fn();
  };

  return (
    <Modal visible transparent statusBarTranslucent animationType="none" onRequestClose={onClose}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close attachment menu" />
      </Animated.View>

      {options.map((o, i) => {
        // Bottom-up: Camera sits closest to the button.
        const centerY = cy - PLUS / 2 - GAP - BTN / 2 - i * (BTN + GAP);
        return (
          <OptionButton
            key={o.key}
            index={i}
            progress={progress}
            left={Math.max(8, cx - BTN / 2)}
            top={centerY - BTN / 2}
            travel={cy - centerY}
            labelMaxWidth={W - (cx + BTN / 2 + 12) - 16}
            label={o.label}
            Icon={o.icon}
            bg={WHITE}
            fg={INK}
            cardBg={WHITE}
            textColor={INK}
            onPress={() => pick(o.onPress)}
          />
        );
      })}

      {/* The + that becomes an X */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close attachment menu"
        onPress={onClose}
        hitSlop={10}
        style={{ position: 'absolute', left: cx - PLUS / 2, top: cy - PLUS / 2 }}
      >
        <Animated.View style={[styles.fab, styles.center, { backgroundColor: colors.primary }, fabStyle]}>
          <Plus size={22} color={colors.onPrimary} strokeWidth={2.4} />
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

function OptionButton({
  index,
  progress,
  left,
  top,
  travel,
  labelMaxWidth,
  label,
  Icon,
  bg,
  fg,
  cardBg,
  textColor,
  onPress,
}: {
  index: number;
  progress: SharedValue<number>;
  left: number;
  top: number;
  travel: number;
  labelMaxWidth: number;
  label: string;
  Icon: any;
  bg: string;
  fg: string;
  cardBg: string;
  textColor: string;
  onPress: () => void;
}) {
  // Each button starts a little after the one below it.
  const style = useAnimatedStyle(() => {
    const start = index * STAGGER;
    const t = interpolate(progress.value, [start, start + (1 - STAGGER * 2)], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: t,
      transform: [{ translateY: (1 - t) * travel }, { scale: 0.35 + 0.65 * t }],
    };
  });
  const labelStyle = useAnimatedStyle(() => {
    const start = index * STAGGER + 0.15;
    const t = interpolate(progress.value, [start, 1], [0, 1], Extrapolation.CLAMP);
    return { opacity: t, transform: [{ translateX: (1 - t) * -12 }] };
  });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ position: 'absolute', left, top, flexDirection: 'row', alignItems: 'center' }}
    >
      <Animated.View style={[styles.option, { backgroundColor: bg }, style]}>
        <Icon size={22} color={fg} strokeWidth={2} />
      </Animated.View>
      <Animated.View style={[styles.label, { backgroundColor: cardBg, maxWidth: Math.max(90, labelMaxWidth) }, labelStyle]}>
        <Text style={[styles.labelText, { color: textColor }]} numberOfLines={1}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(15, 15, 25, 0.38)' },
  center: { alignItems: 'center', justifyContent: 'center' },
  fab: {
    width: PLUS,
    height: PLUS,
    borderRadius: PLUS / 2,
    overflow: 'hidden',
  },
  option: {
    width: BTN,
    height: BTN,
    borderRadius: BTN / 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1e1e3c',
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  label: {
    marginLeft: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    shadowColor: '#1e1e3c',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  labelText: { fontSize: 15, fontWeight: '600' },
});
