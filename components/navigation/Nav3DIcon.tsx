import React, { useEffect, useRef } from 'react';
import { StyleSheet, Animated, ColorValue } from 'react-native';
import { IosSquircleIcon, SquircleIconName } from '../common/IosSquircleIcon';

export type NavTabName = 'dashboard' | 'calendar' | 'timetable' | 'chat' | 'settings';

interface Nav3DIconProps {
  name: NavTabName;
  focused: boolean;
  color?: ColorValue;
  isDarkMode?: boolean;
  primaryColor?: string;
}

const TAB_TO_SQUIRCLE: Record<NavTabName, SquircleIconName> = {
  dashboard: 'dashboard',
  calendar: 'calendar',
  timetable: 'timetable',
  chat: 'message',
  settings: 'settings',
};

export function Nav3DIcon({
  name,
  focused,
  isDarkMode = true,
  primaryColor = '#2563eb',
}: Nav3DIconProps) {
  const anim = useRef(new Animated.Value(focused ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(anim, {
      toValue: focused ? 1 : 0,
      friction: 7,
      tension: 140,
      useNativeDriver: true,
    }).start();
  }, [focused, anim]);

  const scale = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.06],
  });

  // Monochrome inactive state; Lecta blue active state
  const monoBg = isDarkMode ? '#ffffff' : '#000000';
  const monoFg = isDarkMode ? '#000000' : '#ffffff';

  return (
    <Animated.View style={[styles.iconContainer, { transform: [{ scale }] }]}>
      <IosSquircleIcon
        name={TAB_TO_SQUIRCLE[name]}
        shape="circle"
        size={30}
        color={focused ? primaryColor : monoFg}
        iconColor={focused ? '#ffffff' : monoBg}
        borderColor={focused ? primaryColor : monoBg}
        borderWidth={focused ? 0 : 1.4}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
