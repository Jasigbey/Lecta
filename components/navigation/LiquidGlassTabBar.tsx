import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Platform,
  LayoutChangeEvent,
} from 'react-native';
import type { Tabs } from 'expo-router';
import { BlurView } from 'expo-blur';
import Svg, { Defs, LinearGradient as SvgLinearGradient, Stop, Rect } from 'react-native-svg';
import { useTheme, systemFontFamily } from '../../context/ThemeContext';

type TabBarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>
>[0];

export function LiquidGlassTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: TabBarProps) {
  const { colors, isDarkMode } = useTheme();
  const [innerWidth, setInnerWidth] = useState(0);

  // Filter routes: ignore any route with href === null (keeps other pages invisible until code is entered)
  const visibleRoutes = state.routes.filter((route) => {
    const { options } = descriptors[route.key];
    return (options as any).href !== null;
  });

  const tabCount = visibleRoutes.length;
  const tabWidth = innerWidth > 0 && tabCount > 0 ? innerWidth / tabCount : 0;

  const currentRoute = state.routes[state.index];
  const activeVisibleIndex = Math.max(
    0,
    visibleRoutes.findIndex((r) => r.key === currentRoute?.key)
  );

  const translateX = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (tabWidth <= 0) return;
    Animated.spring(translateX, {
      toValue: activeVisibleIndex * tabWidth,
      damping: 20,
      stiffness: 220,
      mass: 0.85,
      useNativeDriver: true,
    }).start();
  }, [activeVisibleIndex, tabWidth, translateX]);

  const handleInnerLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - innerWidth) > 0.5) {
      setInnerWidth(w);
      translateX.setValue(activeVisibleIndex * (w / tabCount));
    }
  };

  const bottomOffset = Math.max(insets.bottom, 12);
  const dockHeight = bottomOffset + 68 + 18;
  const fadeColor = isDarkMode ? '#000000' : colors.background;

  // Outer Liquid Glass capsule styling
  const outerGlassBg = isDarkMode
    ? 'rgba(22, 24, 29, 0.78)'
    : 'rgba(255, 255, 255, 0.78)';
  const outerGlassBorder = isDarkMode
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(0, 0, 0, 0.08)';

  // Concentric inner sliding pill styling (matches Apple / Telegram Liquid Glass)
  const activePillBg = isDarkMode
    ? 'rgba(255, 255, 255, 0.13)'
    : 'rgba(0, 0, 0, 0.06)';
  const activePillBorder = isDarkMode
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(255, 255, 255, 0.85)';

  const inactiveColor = isDarkMode ? '#ffffff' : '#000000';
  const activeColor = colors.primary;

  return (
    <View style={[styles.dockHost, { height: dockHeight }]} pointerEvents="box-none">
      {/* Neutral frosted blur backdrop below and beside the navigation capsule (zero blue color) */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={styles.blurMaskArea}>
          <BlurView
            intensity={isDarkMode ? 24 : 28}
            tint={isDarkMode ? 'dark' : 'light'}
            blurMethod="dimezisBlurViewSdk31Plus"
            style={StyleSheet.absoluteFill}
          />
        </View>
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <SvgLinearGradient id="tabDockNeutralFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={fadeColor} stopOpacity="0" />
              <Stop offset="30%" stopColor={fadeColor} stopOpacity={isDarkMode ? '0.22' : '0.28'} />
              <Stop offset="65%" stopColor={fadeColor} stopOpacity={isDarkMode ? '0.52' : '0.58'} />
              <Stop offset="100%" stopColor={fadeColor} stopOpacity={isDarkMode ? '0.78' : '0.82'} />
            </SvgLinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#tabDockNeutralFade)" />
        </Svg>
      </View>

      <View
        style={[
          styles.outerShadowWrap,
          {
            bottom: bottomOffset,
          },
          tabCount === 1 && {
            left: '32%',
            right: '32%',
          },
        ]}
        pointerEvents="box-none"
      >
      <View
        style={[
          styles.outerCapsule,
          {
            borderColor: outerGlassBorder,
            backgroundColor: outerGlassBg,
          },
        ]}
      >
        <BlurView
          intensity={isDarkMode ? 75 : 85}
          tint={isDarkMode ? 'systemMaterialDark' : 'systemMaterialLight'}
          blurMethod="dimezisBlurViewSdk31Plus"
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: outerGlassBg },
          ]}
        />

        <View style={styles.innerRow} onLayout={handleInnerLayout}>
          {/* Animated concentric active glass pill */}
          {tabWidth > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.activePill,
                {
                  width: tabWidth,
                  backgroundColor: activePillBg,
                  borderColor: activePillBorder,
                  transform: [{ translateX }],
                },
              ]}
            />
          )}

          {visibleRoutes.map((route, index) => {
            const { options } = descriptors[route.key];
            const label =
              typeof options.tabBarLabel === 'string'
                ? options.tabBarLabel
                : options.title ?? route.name;

            const isFocused = currentRoute?.key === route.key;
            const tintColor = isFocused ? activeColor : inactiveColor;
            const badge = options.tabBarBadge;

            const onPress = () => {
              const event = emitter.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });

              if (!isFocused && !event.defaultPrevented) {
                navigateToTab(route.key);
              }
            };

            const onLongPress = () => {
              emitter.emit({
                type: 'tabLongPress',
                target: route.key,
              });
            };

            return (
              <TouchableOpacity
                key={route.key}
                accessibilityRole="button"
                accessibilityState={isFocused ? { selected: true } : {}}
                accessibilityLabel={options.tabBarAccessibilityLabel}
                testID={options.tabBarButtonTestID}
                onPress={onPress}
                onLongPress={onLongPress}
                activeOpacity={0.75}
                style={styles.tabButton}
              >
                <View style={styles.iconWrap}>
                  {options.tabBarIcon?.({
                    focused: isFocused,
                    color: tintColor,
                    size: 22,
                  })}
                  {badge !== undefined && badge !== null && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{badge}</Text>
                    </View>
                  )}
                </View>

                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[
                    styles.label,
                    {
                      color: tintColor,
                      fontWeight: isFocused ? '700' : '600',
                    },
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dockHost: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  blurMaskArea: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 18,
    bottom: 0,
    overflow: 'hidden',
  },
  outerShadowWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: Platform.OS === 'android' ? 8 : 14,
  },
  outerCapsule: {
    height: 68,
    borderRadius: 34,
    borderWidth: 1,
    padding: 4,
    overflow: 'hidden',
  },
  innerRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
  },
  activePill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: 30,
    borderWidth: 0.75,
  },
  tabButton: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    zIndex: 1,
    paddingHorizontal: 2,
  },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 10.5,
    letterSpacing: 0.1,
    fontFamily: systemFontFamily,
    textAlign: 'center',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#ef4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
    fontFamily: systemFontFamily,
  },
});
