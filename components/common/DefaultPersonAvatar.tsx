import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

interface DefaultPersonAvatarProps {
  /** Avatar diameter in dp. Defaults to 48. */
  size?: number;
  /** Adjusts the gray circle shade slightly for dark mode. */
  isDarkMode?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Clean circular default person silhouette icon used wherever a user/contact has no profile photo.
 */
export function DefaultPersonAvatar({
  size = 48,
  isDarkMode = false,
  style,
}: DefaultPersonAvatarProps) {
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle
          cx="12"
          cy="12"
          r="12"
          fill={isDarkMode ? '#7c828d' : '#9aa0aa'}
        />
        <Circle cx="12" cy="8.7" r="3.75" fill="#ffffff" />
        <Path
          fill="#ffffff"
          d="M5 17.7Q12 12.2 19 17.7A9.5 9.5 0 0 1 5 17.7Z"
        />
      </Svg>
    </View>
  );
}
