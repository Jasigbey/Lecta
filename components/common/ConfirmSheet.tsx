import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LogoSpinner } from './LogoSpinner';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertTriangle, X } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import Reanimated from 'react-native-reanimated';
import { usePopFromOrigin } from '../../hooks/usePopFromOrigin';

interface ConfirmSheetProps {
  visible: boolean;
  title: string;
  /** Each string renders as its own paragraph. */
  paragraphs: string[];
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  loading?: boolean;
  /** Destructive (red) styling — default true. */
  destructive?: boolean;
  icon?: React.ReactNode;
}

/**
 * Bottom-sheet confirmation: grabber, tinted warning icon, close button,
 * bold title, quiet explanatory copy and one full-width action pill.
 * Swipe down or tap the backdrop to dismiss.
 */
export function ConfirmSheet({
  visible,
  title,
  paragraphs,
  confirmLabel,
  onConfirm,
  onClose,
  loading = false,
  destructive = true,
  icon,
}: ConfirmSheetProps) {
  const { colors, isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  // Drag offset only — opening/closing grows out of (and back into) the tapped button.
  const translateY = useRef(new Animated.Value(0)).current;
  const pop = usePopFromOrigin(visible);

  const accent = destructive ? colors.danger : colors.primary;
  const accentSoft = destructive
    ? isDarkMode
      ? 'rgba(224, 96, 90, 0.18)'
      : '#fbe7e5'
    : colors.lavender;

  useEffect(() => {
    if (visible) translateY.setValue(0);
  }, [visible, translateY]);

  const dismiss = () => {
    if (loading) return;
    onClose();
  };

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => {
        if (g.dy > 0) translateY.setValue(g.dy);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 110 || g.vy > 0.9) dismiss();
        else Animated.spring(translateY, { toValue: 0, damping: 22, stiffness: 260, useNativeDriver: true }).start();
      },
    })
  ).current;

  return (
    <Modal visible={pop.mounted} transparent animationType="none" statusBarTranslucent onRequestClose={dismiss}>
      <Reanimated.View style={[StyleSheet.absoluteFill, styles.backdrop, pop.backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessibilityLabel="Dismiss" />
      </Reanimated.View>

      <Reanimated.View ref={pop.ref} onLayout={pop.onLayout} style={[styles.sheetDock, pop.cardStyle]}>
      <Animated.View
        {...pan.panHandlers}
        style={[
          styles.sheet,
          {
            backgroundColor: colors.card,
            paddingBottom: Math.max(insets.bottom, 16) + 8,
            transform: [{ translateY }],
          },
        ]}
      >
        <View style={[styles.grabber, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.2)' : '#d9d9de' }]} />

        <View style={styles.topRow}>
          <View style={[styles.iconCircle, { backgroundColor: accentSoft }]}>
            {icon ?? <AlertTriangle size={24} color={accent} fill={accent} stroke={colors.card} strokeWidth={2} />}
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={dismiss}
            style={[styles.closeBtn, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.08)' : '#f1f1f4' }]}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <X size={16} color={colors.textMuted} strokeWidth={2.4} />
          </TouchableOpacity>
        </View>

        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>

        {paragraphs.map((p, i) => (
          <Text key={i} style={[styles.paragraph, { color: colors.textMuted }]}>
            {p}
          </Text>
        ))}

        <TouchableOpacity
          accessibilityRole="button"
          onPress={onConfirm}
          disabled={loading}
          activeOpacity={0.86}
          style={[styles.confirmBtn, { backgroundColor: accent }, loading && { opacity: 0.8 }]}
        >
          {loading ? (
            <LogoSpinner color="#ffffff" />
          ) : (
            <Text style={styles.confirmText}>{confirmLabel}</Text>
          )}
        </TouchableOpacity>
      </Animated.View>
      </Reanimated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: 'rgba(15, 15, 25, 0.32)',
  },
  sheetDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  sheet: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 24,
    paddingTop: 10,
  },
  grabber: {
    alignSelf: 'center',
    width: 38,
    height: 5,
    borderRadius: 3,
    marginBottom: 14,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 18,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
    marginBottom: 14,
  },
  paragraph: {
    fontSize: 16,
    lineHeight: 23,
    marginBottom: 10,
  },
  confirmBtn: {
    height: 56,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  confirmText: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '600',
  },
});
