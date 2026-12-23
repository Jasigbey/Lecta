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
import { useTour } from '../../context/TourContext';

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
  const { tourTarget } = useTour();
  const [innerWidth, setInnerWidth] = useState(0);

  // Filter routes: ignore any route with href === null (keeps other pages invisible until code is entered)
  const visibleRoutes = state.routes.filter((route) => {
    const { options } = descriptors[route.key];
    return (options as any).href !== null;
  });

  // Separate the Settings tab from the 4 main navigation tabs
  const mainRoutes = visibleRoutes.filter((route) => route.name !== 'settings');
  const settingsRoute = visibleRoutes.find((route) => route.name === 'settings');

  const tabCount = mainRoutes.length;
  const tabWidth = innerWidth > 0 && tabCount > 0 ? innerWidth / tabCount : 0;

  const currentRoute = state.routes[state.index];
  const activeMainIndex = mainRoutes.findIndex((r) => r.key === currentRoute?.key);
  const isMainFocused = activeMainIndex >= 0;
  const isSettingsFocused = !!settingsRoute && currentRoute?.key === settingsRoute.key;

  const translateX = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (tabWidth <= 0 || activeMainIndex < 0) return;
    Animated.spring(translateX, {
      toValue: activeMainIndex * tabWidth,
      damping: 20,
      stiffness: 220,
      mass: 0.85,
      useNativeDriver: true,
    }).start();
  }, [activeMainIndex, tabWidth, translateX]);

  const handleInnerLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - innerWidth) > 0.5) {
      setInnerWidth(w);
      if (activeMainIndex >= 0 && tabCount > 0) {
        translateX.setValue(activeMainIndex * (w / tabCount));
      }
    }
  };

  const bottomOffset = Math.max(insets.bottom, 12);
  const dockHeight = bottomOffset + 68 + 18;
  const fadeColor = colors.background;

  // Outer Liquid Glass capsule styling
  const outerGlassBg = isDarkMode
    ? 'rgba(22, 24, 29, 0.78)'
    : 'rgba(255, 255, 255, 0.78)';
  const outerGlassBorder = isDarkMode
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(0, 0, 0, 0.04)';

  // Concentric inner sliding pill styling (matches Apple / Telegram Liquid Glass)
  const activePillBg = isDarkMode
    ? 'rgba(255, 255, 255, 0.13)'
    : 'rgba(0, 0, 0, 0.05)';
  const activePillBorder = isDarkMode
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(255, 255, 255, 0.85)';

  const inactiveColor = colors.textSecondary;
  const activeColor = colors.primary;

  const renderTabContent = (
    route: (typeof visibleRoutes)[number],
    isFocused: boolean,
    tintColor: string,
    showLabel = true
  ) => {
    const { options } = descriptors[route.key];
    const label =
      typeof options.tabBarLabel === 'string'
        ? options.tabBarLabel
        : options.title ?? route.name;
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
        ref={tourTarget(`tab.${route.name}`)}
        accessibilityRole="button"
        accessibilityState={isFocused ? { selected: true } : {}}
        accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
        testID={options.tabBarButtonTestID}
        onPress={onPress}
        onLongPress={onLongPress}
        activeOpacity={0.75}
        style={[styles.tabButton, !showLabel && styles.iconOnlyTabButton]}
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

        {showLabel && (
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
            style={[
              styles.label,
              {
                color: isFocused ? (isDarkMode ? '#ffffff' : colors.primary) : tintColor,
                fontWeight: isFocused ? '700' : '600',
              },
            ]}
          >
            {label}
          </Text>
        )}
      </TouchableOpacity>
    );
  };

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
          styles.dockRow,
          { bottom: bottomOffset },
          tabCount === 1 && !settingsRoute && styles.dockRowSingle,
        ]}
        pointerEvents="box-none"
      >
        {/* Main 4-tab Liquid Glass capsule (Home, Calendar, Timetable, Chat) */}
        <View
          style={[
            styles.outerShadowWrap,
            tabCount === 1 && !settingsRoute && styles.outerShadowSingle,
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
              {/* Animated concentric active glass pill (hidden when detached Settings is active) */}
              {tabWidth > 0 && isMainFocused && (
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

              {mainRoutes.map((route) => {
                const isFocused = currentRoute?.key === route.key;
                const tintColor = isFocused ? activeColor : inactiveColor;
                return renderTabContent(route, isFocused, tintColor, isFocused);
              })}
            </View>
          </View>
        </View>

        {/* Separated Settings icon without outer background */}
        {settingsRoute && (
          <View
            style={[
              styles.settingsShadowWrap,
              {
                shadowOpacity: isSettingsFocused ? 0.48 : 0.3,
              },
            ]}
            pointerEvents="box-none"
          >
            <View style={styles.settingsIconHost}>
              {renderTabContent(settingsRoute, isSettingsFocused, colors.primary, false)}
            </View>
          </View>
        )}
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
  dockRow: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dockRowSingle: {
    justifyContent: 'center',
  },
  outerShadowWrap: {
    flex: 1,
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: Platform.OS === 'android' ? 8 : 14,
  },
  outerShadowSingle: {
    flex: 0,
    width: '38%',
  },
  outerCapsule: {
    height: 68,
    borderRadius: 34,
    borderWidth: 1,
    padding: 3,
    overflow: 'hidden',
  },
  settingsShadowWrap: {
    shadowColor: '#171717',
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: Platform.OS === 'android' ? 8 : 12,
  },
  settingsIconHost: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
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
    borderRadius: 31,
    borderWidth: 0.75,
  },
  tabButton: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    zIndex: 1,
    paddingHorizontal: 2,
  },
  iconOnlyTabButton: {
    gap: 0,
    paddingHorizontal: 0,
  },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 10,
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
    backgroundColor: '#e0605a',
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
