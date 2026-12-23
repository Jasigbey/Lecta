import React from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { LogoSpinner } from './LogoSpinner';
import Svg, { Path, Circle, Rect } from 'react-native-svg';

export type SquircleIconName =
  | 'profile'
  | 'bell'
  | 'appearance'
  | 'user'
  | 'lock'
  | 'privacy'
  | 'sparkles'
  | 'help'
  | 'delete'
  | 'eye'
  | 'read-receipts'
  | 'message'
  | 'activity'
  | 'storage'
  | 'mail'
  | 'hash'
  | 'book'
  | 'graduation'
  | 'users'
  | 'phone'
  | 'folder'
  | 'doc'
  | 'slides'
  | 'archive'
  | 'download'
  | 'share'
  | 'external'
  | 'drive'
  | 'info'
  | 'check-circle'
  | 'calendar'
  | 'dashboard'
  | 'home'
  | 'timetable'
  | 'settings'
  | 'newspaper'
  | 'megaphone'
  | 'upload'
  | 'alert';

export const HOME_ROOF_PROPS = {
  d: 'M3 10.6L12 3.3L21 10.6',
  strokeWidth: 2.2,
};

export const HOME_BODY_PATH =
  'M12 6.2L5.2 11.7V19.2Q5.2 21 7 21H9.7V15.8H14.3V21H17Q18.8 21 18.8 19.2V11.7Z';

export const CHAT_BUBBLE_STROKE_WIDTH = 1.65;

export const CHAT_FRONT_BUBBLE_PATH =
  'M9.2 4.6C12.95 4.6 15.8 7.05 15.8 10.15C15.8 13.25 12.95 15.7 9.2 15.7C8.1 15.7 7.05 15.48 6.15 15.1L3.4 17.3L3.85 13.85C3.05 12.82 2.6 11.54 2.6 10.15C2.6 7.05 5.45 4.6 9.2 4.6Z';

export const CHAT_BACK_BUBBLE_PATH =
  'M16.8 8.95C19.65 9.45 21.5 11.55 21.5 14.05C21.5 15.22 21.08 16.28 20.38 17.15L20.75 20.2L18.1 18.35C17.25 18.68 16.25 18.88 15.15 18.88C13.05 18.88 11.2 17.92 10.2 16.5';

interface IosSquircleIconProps {
  name: SquircleIconName;
  color: string;
  iconColor?: string;
  borderColor?: string;
  borderWidth?: number;
  shape?: 'squircle' | 'circle';
  size?: number;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * Renders an iOS / Telegram Settings-style rounded square (or circle) badge with
 * a crisp filled SF-Symbol-inspired SVG glyph centered inside.
 */
export function IosSquircleIcon({
  name,
  color,
  iconColor = '#ffffff',
  borderColor,
  borderWidth = 0,
  shape = 'squircle',
  size = 34,
  loading = false,
  style,
  children,
}: IosSquircleIconProps) {
  const iconSize = Math.round(size * 0.64);
  const borderRadius = shape === 'circle' ? size / 2 : Math.round(size * 0.25);

  const renderGlyph = () => {
    if (children) {
      return children;
    }
    if (loading) {
      return <LogoSpinner size="small" color={iconColor} />;
    }

    switch (name) {
      case 'profile':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 4a3.2 3.2 0 1 1 0 6.4A3.2 3.2 0 0 1 12 6Zm0 13.8a7.8 7.8 0 0 1-5.65-2.42c.92-1.97 3.1-3.18 5.65-3.18s4.73 1.21 5.65 3.18A7.8 7.8 0 0 1 12 19.8Z"
            />
          </Svg>
        );

      case 'bell':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M12 2.5a1.25 1.25 0 0 0-1.25 1.25v.4A6.5 6.5 0 0 0 5.5 10.5v4.38l-1.45 2.17A1 1 0 0 0 4.88 18.6h14.24a1 1 0 0 0 .83-1.55L18.5 14.88V10.5a6.5 6.5 0 0 0-5.25-6.35v-.4A1.25 1.25 0 0 0 12 2.5ZM9.6 19.6a2.5 2.5 0 0 0 4.8 0H9.6Z"
            />
          </Svg>
        );

      case 'appearance':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Circle
              cx="12"
              cy="12"
              r="9"
              stroke={iconColor}
              strokeWidth="2.1"
              fill="none"
            />
            <Path fill={iconColor} d="M12 3a9 9 0 0 0 0 18V3Z" />
          </Svg>
        );

      case 'user':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Circle cx="12" cy="8" r="4" fill={iconColor} />
            <Path
              fill={iconColor}
              d="M4.5 19.5c0-3.3 3.36-5.5 7.5-5.5s7.5 2.2 7.5 5.5a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1Z"
            />
          </Svg>
        );

      case 'lock':
      case 'privacy':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              fillRule="evenodd"
              clipRule="evenodd"
              d="M7.5 10V7.5a4.5 4.5 0 1 1 9 0V10h.5A2.5 2.5 0 0 1 19.5 12.5v7A2.5 2.5 0 0 1 17 22H7a2.5 2.5 0 0 1-2.5-2.5v-7A2.5 2.5 0 0 1 7 10h.5Zm2-2.5a2.5 2.5 0 0 1 5 0V10h-5V7.5Z"
            />
          </Svg>
        );

      case 'sparkles':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M12 2.2 14.3 8.4l6.2 2.3-6.2 2.3L12 19.2 9.7 13 3.5 10.7l6.2-2.3L12 2.2Zm6.5 13.3 1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1 1-2.5ZM5.5 15l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8L3 17.5l1.8-.7.7-1.8Z"
            />
          </Svg>
        );

      case 'help':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Zm-.1 4.8a3.1 3.1 0 0 1 3.2 3c0 1.48-.88 2.27-1.84 2.86-.56.34-.71.56-.71 1.09v.25a1 1 0 1 1-2 0v-.28c0-1.22.58-1.97 1.54-2.56.67-.41.96-.76.96-1.36a1.15 1.15 0 0 0-2.3-.08 1 1 0 1 1-1.98-.27A3.15 3.15 0 0 1 11.9 7.3Zm-.15 9.7a1.15 1.15 0 1 1 0 2.3 1.15 1.15 0 0 1 0-2.3Z"
            />
          </Svg>
        );

      case 'delete':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M9.5 3a1 1 0 0 0-.94.66L8.08 5H5a1 1 0 1 0 0 2h14a1 1 0 1 0 0-2h-3.08l-.48-1.34A1 1 0 0 0 14.5 3h-5ZM6.4 8.5l.88 10.7A2 2 0 0 0 9.27 21h5.46a2 2 0 0 0 1.99-1.8l.88-10.7H6.4Z"
            />
          </Svg>
        );

      case 'eye':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 5C6.8 5 2.7 8.4 1.3 12c1.4 3.6 5.5 7 10.7 7s9.3-3.4 10.7-7C21.3 8.4 17.2 5 12 5Zm0 10.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"
            />
          </Svg>
        );

      case 'read-receipts':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M16.7 6.3a1 1 0 0 1 1.4 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L5.8 11.8a1 1 0 1 1 1.4-1.4l2.7 2.7 6.8-6.8Zm3.8 2.2a1 1 0 0 1 1.4 1.4l-7.5 7.5a1 1 0 0 1-1.4 0l-.8-.8 1.4-1.4.1.1 6.8-6.8Z"
            />
          </Svg>
        );

      case 'message':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              d={CHAT_BACK_BUBBLE_PATH}
              stroke={iconColor}
              strokeWidth={CHAT_BUBBLE_STROKE_WIDTH}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <Path
              d={CHAT_FRONT_BUBBLE_PATH}
              stroke={iconColor}
              strokeWidth={CHAT_BUBBLE_STROKE_WIDTH}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        );

      case 'activity':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M13.2 2.6a.9.9 0 0 1 1.4.9l-.9 5.5h4.4a.9.9 0 0 1 .7 1.45l-7.4 9.9a.9.9 0 0 1-1.6-.7l.9-5.65H6.3a.9.9 0 0 1-.7-1.45l7.6-9.95Z"
            />
          </Svg>
        );

      case 'storage':
      case 'drive':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M12 3.5c-4.7 0-8 1.3-8 3s3.3 3 8 3 8-1.3 8-3-3.3-3-8-3Zm-8 5.6v3.1c0 1.7 3.3 3 8 3s8-1.3 8-3V9.1c-1.8 1.1-4.8 1.7-8 1.7s-6.2-.6-8-1.7Zm0 5.3v3.1c0 1.7 3.3 3 8 3s8-1.3 8-3v-3.1c-1.8 1.1-4.8 1.7-8 1.7s-6.2-.6-8-1.7Z"
            />
          </Svg>
        );

      case 'mail':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M4.5 5.5A2.5 2.5 0 0 0 2 8v.4l10 5.8 10-5.8V8a2.5 2.5 0 0 0-2.5-2.5h-15ZM22 10.7l-9.3 5.4a1.4 1.4 0 0 1-1.4 0L2 10.7V16a2.5 2.5 0 0 0 2.5 2.5h15A2.5 2.5 0 0 0 22 16v-5.3Z"
            />
          </Svg>
        );

      case 'hash':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M9.6 3.5a1 1 0 0 1 .98 1.2L10.1 7.5h4.4l.5-2.8a1 1 0 1 1 1.97.35L16.53 7.5H19a1 1 0 1 1 0 2h-2.82l-.7 4H18a1 1 0 1 1 0 2h-2.87l-.52 2.95a1 1 0 1 1-1.97-.35l.46-2.6H8.7l-.52 2.95a1 1 0 1 1-1.97-.35l.46-2.6H4a1 1 0 1 1 0-2h3.02l.7-4H5a1 1 0 1 1 0-2h3.07l.5-2.8A1 1 0 0 1 9.6 3.5Zm.15 6-.7 4h4.4l.7-4h-4.4Z"
            />
          </Svg>
        );

      case 'book':
      case 'slides':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M4.5 4.5A2.5 2.5 0 0 0 2 7v10.5A2.5 2.5 0 0 0 4.5 20H11V6.5C9.5 5.2 7 4.5 4.5 4.5Zm15 0c-2.5 0-5 .7-6.5 2V20h6.5a2.5 2.5 0 0 0 2.5-2.5V7a2.5 2.5 0 0 0-2.5-2.5Z"
            />
          </Svg>
        );

      case 'graduation':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M12 3.5 1.8 8.6a.6.6 0 0 0 0 1.08L12 14.8l8.5-4.26V16a1 1 0 1 0 2 0V9.1a.6.6 0 0 0-.33-.54L12 3.5ZM6 13.7V17c0 1.9 2.7 3.5 6 3.5s6-1.6 6-3.5v-3.3l-5.3 2.66a1.5 1.5 0 0 1-1.4 0L6 13.7Z"
            />
          </Svg>
        );

      case 'users':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Circle cx="9" cy="8.5" r="3.2" fill={iconColor} />
            <Circle cx="16.2" cy="9.5" r="2.5" fill={iconColor} />
            <Path
              fill={iconColor}
              d="M2.5 18.8c0-2.7 2.8-4.5 6.5-4.5s6.5 1.8 6.5 4.5a.8.8 0 0 1-.8.8H3.3a.8.8 0 0 1-.8-.8Zm14.2-4.3c2.8.2 4.8 1.7 4.8 4.1a.8.8 0 0 1-.8.8h-3.6c-.1-1.9-.9-3.6-2.4-4.7.6-.13 1.3-.2 2-.2Z"
            />
          </Svg>
        );

      case 'phone':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M6.6 3.8a1.8 1.8 0 0 1 2.2-.3l2.2 1.4a1.8 1.8 0 0 1 .7 2.2l-.7 1.8a1.2 1.2 0 0 0 .27 1.3l2.63 2.63a1.2 1.2 0 0 0 1.3.27l1.8-.7a1.8 1.8 0 0 1 2.2.7l1.4 2.2a1.8 1.8 0 0 1-.3 2.2l-1.3 1.3c-1.2 1.2-3 1.6-4.7 1a17.6 17.6 0 0 1-9.9-9.9c-.6-1.7-.2-3.5 1-4.7l1.2-1.2Z"
            />
          </Svg>
        );

      case 'folder':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M3.5 5.5A2.5 2.5 0 0 1 6 3h3.6a2 2 0 0 1 1.56.75L12.5 5.5H18A2.5 2.5 0 0 1 20.5 8v10A2.5 2.5 0 0 1 18 20.5H6A2.5 2.5 0 0 1 3.5 18V5.5Z"
            />
          </Svg>
        );

      case 'doc':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              fillRule="evenodd"
              clipRule="evenodd"
              d="M6.5 2.5A2.5 2.5 0 0 0 4 5v14a2.5 2.5 0 0 0 2.5 2.5h11A2.5 2.5 0 0 0 20 19V8.8a2.5 2.5 0 0 0-.73-1.77l-3.8-3.8A2.5 2.5 0 0 0 13.7 2.5H6.5ZM8 10a1 1 0 1 0 0 2h8a1 1 0 1 0 0-2H8Zm0 4a1 1 0 1 0 0 2h8a1 1 0 1 0 0-2H8Zm0 4a1 1 0 1 0 0 2h5a1 1 0 1 0 0-2H8Z"
            />
          </Svg>
        );

      case 'archive':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              fillRule="evenodd"
              clipRule="evenodd"
              d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v2A1.5 1.5 0 0 1 18.5 9h-13A1.5 1.5 0 0 1 4 7.5v-2Zm1.5 5h13V18A2.5 2.5 0 0 1 16 20.5H8A2.5 2.5 0 0 1 5.5 18v-7.5Zm4 2.5a1 1 0 1 0 0 2h5a1 1 0 1 0 0-2h-5Z"
            />
          </Svg>
        );

      case 'download':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M12 3a1.2 1.2 0 0 1 1.2 1.2v8.1l2.45-2.45a1.15 1.15 0 1 1 1.63 1.63l-4.43 4.42a1.2 1.2 0 0 1-1.7 0L6.72 11.48a1.15 1.15 0 1 1 1.63-1.63l2.45 2.45V4.2A1.2 1.2 0 0 1 12 3Zm-6.8 14.5a1.2 1.2 0 0 1 1.2 1.2v.6h11.2v-.6a1.2 1.2 0 1 1 2.4 0v1.2A2.1 2.1 0 0 1 17.9 22H6.1A2.1 2.1 0 0 1 4 19.9v-1.2a1.2 1.2 0 0 1 1.2-1.2Z"
            />
          </Svg>
        );

      case 'share':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M12 2.6a1.1 1.1 0 0 1 .78.32l3.8 3.8a1.1 1.1 0 1 1-1.56 1.56l-1.92-1.92V14a1.1 1.1 0 1 1-2.2 0V6.36L8.98 8.28a1.1 1.1 0 0 1-1.56-1.56l3.8-3.8A1.1 1.1 0 0 1 12 2.6ZM5.5 11.5a1.1 1.1 0 0 1 1.1 1.1v6.2h10.8v-6.2a1.1 1.1 0 1 1 2.2 0v6.5A2.2 2.2 0 0 1 17.4 21H6.6a2.2 2.2 0 0 1-2.2-2.2v-6.2a1.1 1.1 0 0 1 1.1-1.1Z"
            />
          </Svg>
        );

      case 'external':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M13.5 3.5a1.1 1.1 0 0 0 0 2.2h3.44l-6.72 6.72a1.1 1.1 0 1 0 1.56 1.56l6.72-6.72v3.44a1.1 1.1 0 1 0 2.2 0V4.6a1.1 1.1 0 0 0-1.1-1.1h-6.1ZM6 6.5A2.5 2.5 0 0 0 3.5 9v9A2.5 2.5 0 0 0 6 20.5h9a2.5 2.5 0 0 0 2.5-2.5v-3.5a1.1 1.1 0 1 0-2.2 0V18a.3.3 0 0 1-.3.3H6a.3.3 0 0 1-.3-.3V9a.3.3 0 0 1 .3-.3h3.5a1.1 1.1 0 1 0 0-2.2H6Z"
            />
          </Svg>
        );

      case 'info':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Zm0 4.5a1.2 1.2 0 1 1 0 2.4A1.2 1.2 0 0 1 12 7Zm-1.1 4.2a1.1 1.1 0 0 1 2.2 0v5.3a1.1 1.1 0 1 1-2.2 0v-5.3Z"
            />
          </Svg>
        );

      case 'check-circle':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Zm4.28 7.53a1.05 1.05 0 0 0-1.56-1.4l-3.9 4.35-1.54-1.55a1.05 1.05 0 0 0-1.48 1.48l2.32 2.32a1.05 1.05 0 0 0 1.52-.04l4.64-5.16Z"
            />
          </Svg>
        );

      case 'calendar':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              fillRule="evenodd"
              clipRule="evenodd"
              d="M7 2.5a1 1 0 0 1 1 1V5h8V3.5a1 1 0 1 1 2 0V5h1a2.5 2.5 0 0 1 2.5 2.5v11A2.5 2.5 0 0 1 19 21H5a2.5 2.5 0 0 1-2.5-2.5v-11A2.5 2.5 0 0 1 5 5h1V3.5a1 1 0 0 1 1-1ZM4.7 10v8.5c0 .17.13.3.3.3h14a.3.3 0 0 0 .3-.3V10H4.7Z"
            />
          </Svg>
        );

      case 'dashboard':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Rect x="3" y="3" width="7.5" height="9.5" rx="2" fill={iconColor} />
            <Rect x="13.5" y="3" width="7.5" height="5.5" rx="2" fill={iconColor} />
            <Rect x="13.5" y="11.5" width="7.5" height="9.5" rx="2" fill={iconColor} />
            <Rect x="3" y="15.5" width="7.5" height="5.5" rx="2" fill={iconColor} />
          </Svg>
        );

      case 'home':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              d={HOME_ROOF_PROPS.d}
              stroke={iconColor}
              strokeWidth={HOME_ROOF_PROPS.strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <Path fill={iconColor} d={HOME_BODY_PATH} />
          </Svg>
        );

      case 'timetable':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1 5a1 1 0 1 1 2 0v4.38l2.95 1.48a1 1 0 1 1-.9 1.78l-3.5-1.75A1 1 0 0 1 11 12V7Z"
            />
          </Svg>
        );

      case 'settings':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              fillRule="evenodd"
              clipRule="evenodd"
              d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915ZM12 8.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Z"
            />
          </Svg>
        );

      case 'newspaper':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              fillRule="evenodd"
              clipRule="evenodd"
              d="M4.5 3.5A2.5 2.5 0 0 0 2 6v12.5A2.5 2.5 0 0 0 4.5 21h14A3.5 3.5 0 0 0 22 17.5V8a1.5 1.5 0 0 0-1.5-1.5H18V6a2.5 2.5 0 0 0-2.5-2.5h-11ZM18 8.7v8.8a1.3 1.3 0 0 1-1.3 1.3 1.3 1.3 0 0 1-1.3-1.3V8.7H18ZM5.5 7.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-3Zm1 6.5a1 1 0 1 0 0 2h5a1 1 0 1 0 0-2h-5Zm0 3a1 1 0 1 0 0 2h3.5a1 1 0 1 0 0-2H6.5Z"
            />
          </Svg>
        );

      case 'megaphone':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M18.6 3.3a1.2 1.2 0 0 1 1.9.98v13.44a1.2 1.2 0 0 1-1.9.98l-5.75-3.95H9.5l1.25 4.05a1.2 1.2 0 0 1-1.15 1.55H7.7a1.2 1.2 0 0 1-1.14-.83L5.1 14.75H4.5A2.5 2.5 0 0 1 2 12.25v-2.5a2.5 2.5 0 0 1 2.5-2.5h8.35L18.6 3.3Z"
            />
          </Svg>
        );

      case 'upload':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              d="M12 3a1.2 1.2 0 0 1 .85.35l4.43 4.42a1.15 1.15 0 1 1-1.63 1.63L13.2 6.95v8.1a1.2 1.2 0 1 1-2.4 0v-8.1L8.35 9.4a1.15 1.15 0 1 1-1.63-1.63l4.43-4.42A1.2 1.2 0 0 1 12 3Zm-6.8 14.5a1.2 1.2 0 0 1 1.2 1.2v.6h11.2v-.6a1.2 1.2 0 1 1 2.4 0v1.2A2.1 2.1 0 0 1 17.9 22H6.1A2.1 2.1 0 0 1 4 19.9v-1.2a1.2 1.2 0 0 1 1.2-1.2Z"
            />
          </Svg>
        );

      case 'alert':
        return (
          <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24">
            <Path
              fill={iconColor}
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Zm0 4.3a1.15 1.15 0 0 1 1.15 1.15v5.1a1.15 1.15 0 1 1-2.3 0v-5.1A1.15 1.15 0 0 1 12 6.8Zm0 8.9a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5Z"
            />
          </Svg>
        );

      default:
        return <Rect width={12} height={12} rx={3} fill={iconColor} />;
    }
  };

  return (
    <View
      style={[
        styles.squircle,
        {
          width: size,
          height: size,
          borderRadius,
          backgroundColor: color,
          borderColor,
          borderWidth,
        },
        style,
      ]}
    >
      {renderGlyph()}
    </View>
  );
}

const styles = StyleSheet.create({
  squircle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
