import React, { useEffect, useRef } from 'react';
import { StyleSheet, Animated, ColorValue, Easing, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  IosSquircleIcon,
  SquircleIconName,
  HOME_ROOF_PROPS,
  HOME_BODY_PATH,
  CHAT_BUBBLE_STROKE_WIDTH,
  CHAT_FRONT_BUBBLE_PATH,
  CHAT_BACK_BUBBLE_PATH,
} from '../common/IosSquircleIcon';

export type NavTabName = 'dashboard' | 'home' | 'calendar' | 'timetable' | 'chat' | 'settings';

interface Nav3DIconProps {
  name: NavTabName;
  focused: boolean;
  color?: ColorValue;
  size?: number;
  isDarkMode?: boolean;
  primaryColor?: string;
  activeBadgeColor?: string;
  activeIconColor?: string;
  /** Thin ring drawn around the active icon (the accent). */
  activeRingColor?: string;
  inactiveColor?: string;
  inactiveFillColor?: string;
}

const TAB_TO_SQUIRCLE: Record<NavTabName, SquircleIconName> = {
  dashboard: 'dashboard',
  home: 'home',
  calendar: 'calendar',
  timetable: 'timetable',
  chat: 'message',
  settings: 'settings',
};

const ANIM_DURATION: Record<NavTabName, number> = {
  settings: 1100,
  home: 750,
  dashboard: 750,
  calendar: 820,
  timetable: 880,
  chat: 720,
};

export function Nav3DIcon({
  name,
  focused,
  size = 40,
  isDarkMode = true,
  primaryColor = '#171717',
  activeBadgeColor,
  activeIconColor = '#ffffff',
  activeRingColor = '#5b5bd6',
  inactiveColor,
  inactiveFillColor,
}: Nav3DIconProps) {
  const anim = useRef(new Animated.Value(focused ? 1 : 0)).current;
  const activateAnim = useRef(new Animated.Value(0)).current;
  const prevFocusedRef = useRef(focused);

  useEffect(() => {
    Animated.spring(anim, {
      toValue: focused ? 1 : 0,
      friction: 7,
      tension: 140,
      useNativeDriver: true,
    }).start();

    if (focused && !prevFocusedRef.current) {
      activateAnim.setValue(0);
      Animated.timing(activateAnim, {
        toValue: 1,
        duration: ANIM_DURATION[name] ?? 800,
        easing:
          name === 'timetable' || name === 'home'
            ? Easing.inOut(Easing.cubic)
            : Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
    prevFocusedRef.current = focused;
  }, [focused, name, anim, activateAnim]);

  const scale = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.06],
  });

  const getIconMotionStyle = () => {
    switch (name) {
      case 'settings':
        return {
          transform: [
            {
              rotate: activateAnim.interpolate({
                inputRange: [0, 1],
                outputRange: ['0deg', '360deg'],
              }),
            },
          ],
        };
      case 'home':
        return undefined;
      case 'dashboard':
        return {
          transform: [
            {
              translateY: activateAnim.interpolate({
                inputRange: [0, 0.32, 0.65, 1],
                outputRange: [0, -6, 2, 0],
              }),
            },
            {
              scale: activateAnim.interpolate({
                inputRange: [0, 0.32, 0.7, 1],
                outputRange: [1, 1.12, 0.97, 1],
              }),
            },
          ],
        };
      case 'calendar':
        return {
          transform: [
            {
              translateY: activateAnim.interpolate({
                inputRange: [0, 0.25, 0.6, 1],
                outputRange: [0, -4, 1, 0],
              }),
            },
            {
              rotate: activateAnim.interpolate({
                inputRange: [0, 0.25, 0.55, 0.8, 1],
                outputRange: ['0deg', '-14deg', '10deg', '-4deg', '0deg'],
              }),
            },
          ],
        };
      case 'timetable':
        return {
          transform: [
            {
              rotate: activateAnim.interpolate({
                inputRange: [0, 0.2, 0.35, 0.55, 0.7, 1],
                outputRange: ['0deg', '20deg', '14deg', '32deg', '24deg', '0deg'],
              }),
            },
          ],
        };
      case 'chat':
        return undefined;
    }
  };

  // Monochrome inactive state by default; custom colors supported (e.g. detached Settings button)
  const monoBg = inactiveColor ?? (isDarkMode ? '#ffffff' : '#000000');
  const monoFg = inactiveFillColor ?? (isDarkMode ? '#000000' : '#ffffff');
  const resolvedActiveBg = activeBadgeColor ?? primaryColor;
  const activeGlyphColor = focused ? activeIconColor : monoBg;
  const iconSize = Math.round(size * 0.64);
  const roofLiftY = -Math.max(3, Math.round(size * 0.09));

  const homeRoofStyle = {
    transform: [
      {
        translateY: activateAnim.interpolate({
          inputRange: [0, 0.38, 0.72, 1],
          outputRange: [0, roofLiftY, 0.5, 0],
        }),
      },
    ],
  };

  const chatFrontStyle = {
    transform: [
      {
        translateY: activateAnim.interpolate({
          inputRange: [0, 0.28, 0.62, 1],
          outputRange: [0, -2.5, 0.8, 0],
        }),
      },
      {
        scale: activateAnim.interpolate({
          inputRange: [0, 0.28, 0.62, 1],
          outputRange: [1, 1.1, 0.97, 1],
        }),
      },
      {
        rotate: activateAnim.interpolate({
          inputRange: [0, 0.25, 0.6, 1],
          outputRange: ['0deg', '-6deg', '3deg', '0deg'],
        }),
      },
    ],
  };

  const chatBackStyle = {
    transform: [
      {
        translateY: activateAnim.interpolate({
          inputRange: [0, 0.2, 0.55, 0.85, 1],
          outputRange: [0, 0.5, -2.5, 0.5, 0],
        }),
      },
      {
        scale: activateAnim.interpolate({
          inputRange: [0, 0.2, 0.55, 0.85, 1],
          outputRange: [1, 0.93, 1.1, 0.98, 1],
        }),
      },
    ],
  };

  return (
    <Animated.View style={[styles.iconContainer, { transform: [{ scale }] }]}>
      <Animated.View style={getIconMotionStyle()}>
        <IosSquircleIcon
          name={TAB_TO_SQUIRCLE[name]}
          shape="circle"
          size={size}
          color={focused ? resolvedActiveBg : monoFg}
          iconColor={activeGlyphColor}
          borderColor={monoBg}
          borderWidth={focused ? 0 : 1.4}
        >
          {name === 'home' ? (
            <View style={{ width: iconSize, height: iconSize }}>
              <View style={StyleSheet.absoluteFill}>
                <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
                  <Path fill={activeGlyphColor} d={HOME_BODY_PATH} />
                </Svg>
              </View>
              <Animated.View style={[StyleSheet.absoluteFill, homeRoofStyle]}>
                <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
                  <Path
                    d={HOME_ROOF_PROPS.d}
                    stroke={activeGlyphColor}
                    strokeWidth={HOME_ROOF_PROPS.strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                </Svg>
              </Animated.View>
            </View>
          ) : name === 'chat' ? (
            <View style={{ width: iconSize, height: iconSize }}>
              <Animated.View style={[StyleSheet.absoluteFill, chatBackStyle]}>
                <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
                  <Path
                    d={CHAT_BACK_BUBBLE_PATH}
                    stroke={activeGlyphColor}
                    strokeWidth={CHAT_BUBBLE_STROKE_WIDTH}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                </Svg>
              </Animated.View>
              <Animated.View style={[StyleSheet.absoluteFill, chatFrontStyle]}>
                <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
                  <Path
                    d={CHAT_FRONT_BUBBLE_PATH}
                    stroke={activeGlyphColor}
                    strokeWidth={CHAT_BUBBLE_STROKE_WIDTH}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                </Svg>
              </Animated.View>
            </View>
          ) : undefined}
        </IosSquircleIcon>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
