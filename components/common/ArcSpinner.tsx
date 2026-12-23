import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import { LogoSpinner } from './LogoSpinner';

interface ArcSpinnerProps {
  /** Size of the spinner in dp. Defaults to 22. */
  size?: number;
  /** Kept for compatibility with older call sites (ignored). */
  strokeWidth?: number;
  /** Colour of the echo arcs. */
  color?: string;
  /** Kept for compatibility with older call sites (ignored). */
  trackColor?: string;
  /** Kept for compatibility with older call sites (ignored). */
  duration?: number;
  style?: StyleProp<ViewStyle>;
}

/** Legacy name for the app's loading indicator — now renders the Echo logo spinner. */
export function ArcSpinner({ size = 22, color, style }: ArcSpinnerProps) {
  return <LogoSpinner size={size} color={color} style={style} />;
}
