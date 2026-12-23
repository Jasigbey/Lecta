import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { LogoSpinner } from './LogoSpinner';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import Animated from 'react-native-reanimated';
import { usePopFromOrigin } from '../../hooks/usePopFromOrigin';

import { PressableScale } from './PressableScale';
export interface PopoverAnchor {
  x: number;
  y: number;
}

/**
 * Extracts window coordinates from any React Native press/longPress event.
 */
export function getAnchorFromEvent(e?: any): PopoverAnchor | null {
  const x = e?.nativeEvent?.pageX;
  const y = e?.nativeEvent?.pageY;
  if (
    typeof x === 'number' &&
    typeof y === 'number' &&
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    (x > 0 || y > 0)
  ) {
    return { x, y };
  }
  return null;
}

/**
 * Clamps a floating menu/popover near an anchor coordinate within safe screen bounds.
 */
export function computePopoverPosition(params: {
  anchor: PopoverAnchor;
  width: number;
  height: number;
  windowWidth: number;
  windowHeight: number;
  topInset: number;
  bottomInset: number;
}) {
  const { anchor, width, height, windowWidth, windowHeight, topInset, bottomInset } = params;
  const margin = 14;
  const minTop = topInset + 10;
  const maxBottom = windowHeight - bottomInset - 12;

  const isRightSide = anchor.x >= windowWidth * 0.56;
  const isLeftSide = anchor.x <= windowWidth * 0.44;

  let left: number;
  if (isRightSide) {
    left = anchor.x - width + 18;
  } else if (isLeftSide) {
    left = anchor.x - 18;
  } else {
    left = anchor.x - width / 2;
  }
  left = Math.max(margin, Math.min(left, windowWidth - width - margin));

  const gap = 10;
  const spaceBelow = maxBottom - (anchor.y + gap);
  const spaceAbove = anchor.y - gap - minTop;

  let top: number;
  if (spaceBelow >= height || spaceBelow >= spaceAbove) {
    top = Math.min(anchor.y + gap, maxBottom - height);
  } else {
    top = Math.max(minTop, anchor.y - height - gap);
  }
  top = Math.max(minTop, Math.min(top, maxBottom - height));

  return {
    left,
    top,
    alignItems: (isRightSide ? 'flex-end' : 'flex-start') as 'flex-end' | 'flex-start',
  };
}

export interface GlassActionItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
  destructive?: boolean;
  dividerBefore?: boolean;
  loading?: boolean;
  disabled?: boolean;
  keepOpen?: boolean;
  onPress: () => void | Promise<void>;
}

interface GlassActionModalProps {
  visible: boolean;
  onClose: () => void;
  previewTitle?: string;
  previewSubtitle?: string;
  actions: GlassActionItem[];
  anchor?: PopoverAnchor | null;
  align?: 'flex-start' | 'flex-end' | 'center';
}

const MENU_WIDTH = 248;

/**
 * Telegram / iOS Liquid Glass blurred context menu modal (without emoji reactions),
 * anchored near the tapped control when coordinates are provided.
 */
export function GlassActionModal({
  visible,
  onClose,
  previewTitle,
  previewSubtitle,
  actions,
  anchor,
  align = 'center',
}: GlassActionModalProps) {
  const { colors, isDarkMode } = useTheme();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const estimatedHeight =
    (previewTitle || previewSubtitle ? 68 : 0) +
    actions.length * 47 +
    actions.filter((a) => a.dividerBefore).length * 7 +
    16;

  const [measuredHeight, setMeasuredHeight] = useState<number>(estimatedHeight);
  const pop = usePopFromOrigin(visible, anchor);

  useEffect(() => {
    if (!visible) {
      setMeasuredHeight(estimatedHeight);
    }
  }, [visible, estimatedHeight]);

  if (!pop.mounted) return null;

  const menuBg = isDarkMode
    ? 'rgba(34, 36, 42, 0.88)'
    : 'rgba(255, 255, 255, 0.94)';
  const menuBorder = isDarkMode
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(15, 23, 42, 0.08)';
  const dividerColor = isDarkMode
    ? 'rgba(255, 255, 255, 0.09)'
    : 'rgba(15, 23, 42, 0.08)';

  const effectiveHeight = measuredHeight > 0 ? measuredHeight : estimatedHeight;
  const pos = anchor
    ? computePopoverPosition({
        anchor,
        width: MENU_WIDTH,
        height: effectiveHeight,
        windowWidth,
        windowHeight,
        topInset: insets.top,
        bottomInset: insets.bottom,
      })
    : null;

  return (
    <Modal
      visible={pop.mounted}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Animated.View style={[StyleSheet.absoluteFill, pop.backdropStyle]}>
        <BlurView
          intensity={isDarkMode ? 55 : 40}
          tint={isDarkMode ? 'dark' : 'light'}
          blurMethod="dimezisBlurViewSdk31Plus"
          style={StyleSheet.absoluteFill}
        />
        <TouchableOpacity accessibilityRole="button"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: isDarkMode ? 'rgba(0,0,0,0.48)' : 'rgba(15,23,42,0.22)' },
          ]}
          activeOpacity={1}
          onPress={onClose}
        />
        </Animated.View>

        <Animated.View
          ref={pop.ref}
          pointerEvents="box-none"
          onLayout={(ev) => {
            const h = ev.nativeEvent.layout.height;
            if (h > 0 && Math.abs(h - measuredHeight) > 2) {
              setMeasuredHeight(h);
            }
            pop.onLayout();
          }}
          style={[
            pop.cardStyle,
            pos
              ? [
                  styles.anchoredWrap,
                  {
                    top: pos.top,
                    left: pos.left,
                    alignItems: pos.alignItems,
                  },
                ]
              : [styles.centeredWrap, { alignItems: align }],
          ]}
        >
          {(previewTitle || previewSubtitle) && (
            <View
              style={[
                styles.previewCard,
                {
                  backgroundColor: colors.card,
                  borderColor: menuBorder,
                },
              ]}
            >
              {previewTitle ? (
                <Text
                  style={[styles.previewTitle, { color: colors.text }]}
                  numberOfLines={2}
                >
                  {previewTitle}
                </Text>
              ) : null}
              {previewSubtitle ? (
                <Text
                  style={[styles.previewSubtitle, { color: colors.textSecondary }]}
                  numberOfLines={3}
                >
                  {previewSubtitle}
                </Text>
              ) : null}
            </View>
          )}

          <View
            style={[
              styles.menuCard,
              { backgroundColor: menuBg, borderColor: menuBorder },
            ]}
          >
            <BlurView
              intensity={isDarkMode ? 75 : 85}
              tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
              blurMethod="dimezisBlurViewSdk31Plus"
              style={StyleSheet.absoluteFill}
            />

            {actions.map((action) => (
              <React.Fragment key={action.key}>
                {action.dividerBefore && (
                  <View style={[styles.divider, { backgroundColor: dividerColor }]} />
                )}
                <PressableScale accessibilityRole="button"
                  style={styles.menuRow}
                  activeOpacity={0.68}
                  disabled={action.disabled || action.loading}
                  onPress={() => {
                    if (!action.keepOpen) {
                      onClose();
                    }
                    action.onPress();
                  }}
                >
                  <View style={styles.menuIconWrap}>
                    {action.loading ? (
                      <LogoSpinner
                        size="small"
                        color={action.destructive ? colors.danger : colors.text}
                      />
                    ) : (
                      action.icon
                    )}
                  </View>
                  <Text
                    style={[
                      styles.menuLabel,
                      { color: action.destructive ? colors.danger : colors.text },
                    ]}
                  >
                    {action.label}
                  </Text>
                </PressableScale>
              </React.Fragment>
            ))}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  centeredWrap: {
    width: '100%',
  },
  anchoredWrap: {
    position: 'absolute',
    width: MENU_WIDTH,
  },
  previewCard: {
    maxWidth: 280,
    minWidth: MENU_WIDTH,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 15,
    paddingVertical: 11,
    marginBottom: 8,
  },
  previewTitle: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  previewSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 3,
  },
  menuCard: {
    width: MENU_WIDTH,
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    paddingVertical: 4,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  menuIconWrap: {
    width: 26,
    alignItems: 'flex-start',
    justifyContent: 'center',
    marginRight: 10,
  },
  menuLabel: {
    fontSize: 16,
    fontWeight: '500',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 3,
    marginHorizontal: 14,
  },
});
