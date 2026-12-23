import React, { useRef, useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  Animated,
  PanResponder,
  Platform,
  Modal,
} from 'react-native';
import { Newspaper, ArrowRight, X, Sparkles, ChevronRight } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';

let BlurViewComponent: any = null;
try {
  BlurViewComponent = require('expo-blur').BlurView;
} catch (_) {
  BlurViewComponent = null;
}

interface NewsSwipeNoticeModalProps {
  visible: boolean;
  onDismiss: () => void;
  onSwipeToOpen: () => void;
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export function NewsSwipeNoticeModal({
  visible,
  onDismiss,
  onSwipeToOpen,
}: NewsSwipeNoticeModalProps) {
  const { colors, isDarkMode } = useTheme();

  // Entrance animations
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.92)).current;

  // Track measurements for the swipe button
  const [trackWidth, setTrackWidth] = useState(SCREEN_WIDTH - 80);
  const KNOB_SIZE = 48;
  const PADDING = 4;
  const maxDrag = Math.max(10, trackWidth - KNOB_SIZE - PADDING * 2);

  const knobX = useRef(new Animated.Value(0)).current;
  const knobXRef = useRef(0);

  useEffect(() => {
    if (visible) {
      knobX.setValue(0);
      knobXRef.current = 0;
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 240,
          useNativeDriver: true,
        }),
        Animated.spring(scaleAnim, {
          toValue: 1,
          damping: 20,
          stiffness: 260,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, fadeAnim, scaleAnim]);

  const triggerOpen = () => {
    Animated.timing(knobX, {
      toValue: maxDrag,
      duration: 140,
      useNativeDriver: true,
    }).start(() => {
      onSwipeToOpen();
    });
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 3,
      onPanResponderGrant: () => {
        knobX.stopAnimation();
      },
      onPanResponderMove: (_, gesture) => {
        const newX = Math.max(0, Math.min(gesture.dx, maxDrag));
        knobX.setValue(newX);
        knobXRef.current = newX;
      },
      onPanResponderRelease: (_, gesture) => {
        const threshold = maxDrag * 0.35;
        const reached = knobXRef.current >= threshold || gesture.vx > 0.25;

        if (reached) {
          triggerOpen();
        } else {
          Animated.spring(knobX, {
            toValue: 0,
            damping: 18,
            mass: 0.6,
            stiffness: 220,
            useNativeDriver: true,
          }).start(() => {
            knobXRef.current = 0;
          });
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(knobX, {
          toValue: 0,
          damping: 18,
          useNativeDriver: true,
        }).start(() => {
          knobXRef.current = 0;
        });
      },
    })
  ).current;

  // Track text opacity dims as knob is swiped forward
  const textOpacity = knobX.interpolate({
    inputRange: [0, maxDrag * 0.65, maxDrag],
    outputRange: [1, 0.2, 0],
    extrapolate: 'clamp',
  });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onDismiss}
    >
      <Animated.View
        style={[
          styles.fullScreenOverlay,
          {
            opacity: fadeAnim,
          },
        ]}
      >
        {/* Blurred / Frosted backdrop covering entire screen */}
        {BlurViewComponent ? (
          <BlurViewComponent
            intensity={Platform.OS === 'ios' ? 45 : 75}
            tint={isDarkMode ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          />
        ) : null}

        <TouchableOpacity accessibilityRole="button"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: isDarkMode
                ? 'rgba(0, 0, 0, 0.78)'
                : 'rgba(15, 23, 42, 0.52)',
            },
          ]}
          activeOpacity={1}
          onPress={onDismiss}
        />

        {/* Floating Notice Card */}
        <Animated.View
          style={[
            styles.floatingCard,
            {
              backgroundColor: isDarkMode ? '#111111' : '#ffffff',
              borderColor: isDarkMode ? '#26262d' : '#ececef',
              transform: [{ scale: scaleAnim }],
            },
          ]}
        >
          {/* Top Row: Badge & Dismiss Icon */}
          <View style={styles.cardHeaderRow}>
            <View
              style={[
                styles.badgePill,
                {
                  backgroundColor: isDarkMode ? '#26262d' : '#f4f4f5',
                  borderColor: isDarkMode ? '#3f3f46' : '#e5e5e5',
                },
              ]}
            >
              <Sparkles size={12} color={colors.primary} />
              <Text style={[styles.badgeText, { color: colors.primary }]}>
                CAMPUS NEWS
              </Text>
            </View>

            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close"
              onPress={onDismiss}
              style={[
                styles.closeIconBtn,
                {
                  backgroundColor: isDarkMode ? '#1c1c1c' : '#f4f4f7',
                  borderColor: isDarkMode ? '#2c2c2c' : '#ececef',
                },
              ]}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              activeOpacity={0.7}
            >
              <X size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Big Icon + Title */}
          <View style={styles.titleSection}>
            <View
              style={[
                styles.bigIconBg,
                {
                  backgroundColor: colors.primary + '18',
                  borderColor: colors.primary + '35',
                },
              ]}
            >
              <Newspaper size={28} color={colors.primary} />
            </View>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Swipe to Read Campus News!
            </Text>
            <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
              Swipe smoothly from the <Text style={{ fontWeight: '600', color: colors.primary }}>left edge of your screen</Text> anytime to pull out breaking university news, notices, and club events.
            </Text>
          </View>

          {/* Interactive Swipe Button */}
          <TouchableOpacity accessibilityRole="button"
            activeOpacity={0.9}
            onPress={triggerOpen}
            style={[
              styles.swipeTrack,
              {
                backgroundColor: isDarkMode ? '#1a1a1f' : '#f4f4f7',
                borderColor: isDarkMode ? '#26262d' : '#d4d4dc',
              },
            ]}
            onLayout={(e) => {
              const width = e.nativeEvent.layout.width;
              if (width > 0) setTrackWidth(width);
            }}
          >
            {/* Background label with chevrons */}
            <Animated.View style={[styles.swipeTrackContent, { opacity: textOpacity }]}>
              <Text
                style={[
                  styles.swipeTrackText,
                  { color: isDarkMode ? '#a1a1aa' : '#5f5f6b' },
                ]}
              >
                Swipe or tap to open
              </Text>
              <View style={styles.chevronRow}>
                <ChevronRight size={14} color={colors.primary} />
                <ChevronRight size={14} color={colors.primary} style={{ marginLeft: -8, opacity: 0.7 }} />
                <ChevronRight size={14} color={colors.primary} style={{ marginLeft: -8, opacity: 0.4 }} />
              </View>
            </Animated.View>

            {/* Draggable Knob */}
            <Animated.View
              style={[
                styles.swipeKnob,
                {
                  backgroundColor: colors.primary,
                  transform: [{ translateX: knobX }],
                },
              ]}
              {...panResponder.panHandlers}
            >
              <ArrowRight size={20} color={colors.onPrimary} strokeWidth={2.5} />
            </Animated.View>
          </TouchableOpacity>

          {/* Quick tap button & dismiss link */}
          <View style={styles.footerRow}>
            <TouchableOpacity accessibilityRole="button"
              style={styles.secondaryDismissBtn}
              onPress={onDismiss}
              activeOpacity={0.7}
            >
              <Text style={[styles.secondaryDismissText, { color: colors.textMuted }]}>
                Got it, dismiss notice
              </Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fullScreenOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    backgroundColor: 'transparent',
  },
  floatingCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 26,
    borderWidth: 1.5,
    padding: 22,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.35,
    shadowRadius: 28,
    elevation: 20,
    zIndex: 10,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  closeIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  titleSection: {
    alignItems: 'center',
    marginBottom: 20,
  },
  bigIconBg: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: '600',
    letterSpacing: -0.4,
    marginBottom: 8,
    textAlign: 'center',
  },
  cardSubtitle: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    paddingHorizontal: 10,
  },
  swipeTrack: {
    height: 56,
    borderRadius: 28,
    borderWidth: 1.5,
    padding: 4,
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  swipeTrackContent: {
    position: 'absolute',
    left: 60,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  swipeTrackText: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  chevronRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  swipeKnob: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 6,
  },
  footerRow: {
    marginTop: 14,
    alignItems: 'center',
  },
  secondaryDismissBtn: {
    paddingVertical: 6,
    paddingHorizontal: 16,
  },
  secondaryDismissText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
