import React from 'react';
import { Image, ImageStyle, StyleProp } from 'react-native';

/**
 * 3D emoji icons (Microsoft Fluent Emoji 3D, MIT — see assets/emoji/README.md).
 * The named exports are drop-in replacements for lucide icons: they accept the
 * same `size` / `color` / `strokeWidth` props (colour and stroke are ignored,
 * since the artwork is already coloured).
 */

const SOURCES = {
  books: require('../../assets/emoji/books.png'),
  microphone: require('../../assets/emoji/microphone.png'),
  calendar: require('../../assets/emoji/calendar.png'),
  megaphone: require('../../assets/emoji/megaphone.png'),
  sparkles: require('../../assets/emoji/sparkles.png'),
  folder: require('../../assets/emoji/folder.png'),
  folderBlue: require('../../assets/emoji/folder_blue.png'),
  alarm: require('../../assets/emoji/alarm.png'),
  speech: require('../../assets/emoji/speech.png'),
  party: require('../../assets/emoji/party.png'),
  gradcap: require('../../assets/emoji/gradcap.png'),
  fire: require('../../assets/emoji/fire.png'),
} as const;

export type Emoji3DName = keyof typeof SOURCES;

interface Emoji3DProps {
  name: Emoji3DName;
  size?: number;
  style?: StyleProp<ImageStyle>;
}

/** 3D artwork reads a little small next to line icons, so it's drawn ~18% larger. */
const SCALE = 1.18;

export function Emoji3D({ name, size = 24, style }: Emoji3DProps) {
  const px = Math.round(size * SCALE);
  return (
    <Image
      source={SOURCES[name]}
      style={[{ width: px, height: px }, style]}
      resizeMode="contain"
      accessibilityIgnoresInvertColors
    />
  );
}

type IconLikeProps = {
  size?: number;
  color?: string;
  strokeWidth?: number;
  style?: StyleProp<ImageStyle>;
  fill?: string;
};

/** Drop-in for lucide's BookOpen. */
export function Books3D({ size = 24, style }: IconLikeProps) {
  return <Emoji3D name="books" size={size} style={style} />;
}

/** Drop-in for lucide's Mic. */
export function Mic3D({ size = 24, style }: IconLikeProps) {
  return <Emoji3D name="microphone" size={size} style={style} />;
}
