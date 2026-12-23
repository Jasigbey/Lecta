import React, { useEffect, useRef } from 'react';
import {
  Platform,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

interface OtpCodeTilesProps {
  value: string;
  onChangeText: (code: string) => void;
  length?: number;
  isDark?: boolean;
  hasError?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  accentColor?: string;
}

function OtpTile({
  char,
  isActive,
  isFilled,
  isDark,
  hasError,
  accentColor,
  compact,
}: {
  compact?: boolean;
  char: string;
  isActive: boolean;
  isFilled: boolean;
  isDark: boolean;
  hasError: boolean;
  accentColor: string;
}) {
  const popScale = useSharedValue(isFilled ? 1 : 0.85);
  const charOpacity = useSharedValue(isFilled ? 1 : 0);
  const cursorOpacity = useSharedValue(1);

  useEffect(() => {
    if (isFilled) {
      popScale.value = 0.72;
      charOpacity.value = 0;
      popScale.value = withSpring(1, { damping: 14, stiffness: 260, mass: 0.65 });
      charOpacity.value = withTiming(1, { duration: 140 });
    } else {
      popScale.value = withTiming(1, { duration: 120 });
      charOpacity.value = 0;
    }
  }, [char, isFilled, popScale, charOpacity]);

  useEffect(() => {
    if (isActive && !isFilled) {
      cursorOpacity.value = 1;
      cursorOpacity.value = withRepeat(
        withSequence(
          withTiming(0.2, { duration: 480 }),
          withTiming(1, { duration: 480 })
        ),
        -1,
        false
      );
    } else {
      cursorOpacity.value = 0;
    }
  }, [isActive, isFilled, cursorOpacity]);

  const charStyle = useAnimatedStyle(() => ({
    opacity: charOpacity.value,
    transform: [{ scale: popScale.value }],
  }));

  const cursorStyle = useAnimatedStyle(() => ({
    opacity: cursorOpacity.value,
  }));

  // Flat, borderless fields (no shadows) — quiet grey that darkens slightly when active.
  const bg = hasError
    ? isDark
      ? 'rgba(224, 96, 90, 0.2)'
      : '#fbe4e2'
    : isActive
    ? isDark
      ? 'rgba(255,255,255,0.12)'
      : '#e1e1e8'
    : isDark
    ? 'rgba(255,255,255,0.07)'
    : '#ebebf0';

  const textColor = hasError
    ? isDark
      ? '#f0a8a3'
      : '#d0544e'
    : isDark
    ? '#ffffff'
    : '#111114';

  return (
    <View style={[styles.tile, compact && styles.tileCompact, { backgroundColor: bg }]}>
      {isFilled ? (
        <Animated.Text style={[styles.tileDigit, compact && styles.tileDigitCompact, { color: textColor }, charStyle]}>
          {char}
        </Animated.Text>
      ) : isActive ? (
        <Animated.View
          style={[
            styles.cursorBar,
            { backgroundColor: accentColor },
            cursorStyle,
          ]}
        />
      ) : null}
    </View>
  );
}

/**
 * Flat, borderless OTP digit fields (grouped 3 – 3) with typing animations and OS email/SMS autofill.
 */
export function OtpCodeTiles({
  value,
  onChangeText,
  length = 6,
  isDark = false,
  hasError = false,
  disabled = false,
  autoFocus = true,
  accentColor = '#171717',
}: OtpCodeTilesProps) {
  const inputRef = useRef<any>(null);
  const shakeX = useSharedValue(0);

  useEffect(() => {
    if (hasError) {
      shakeX.value = withSequence(
        withTiming(-8, { duration: 55 }),
        withTiming(8, { duration: 55 }),
        withTiming(-6, { duration: 55 }),
        withTiming(6, { duration: 55 }),
        withTiming(0, { duration: 55 })
      );
    }
  }, [hasError, shakeX]);

  const rowAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const digits = value.replace(/[^0-9]/g, '').slice(0, length);

  return (
    <TouchableOpacity accessibilityRole="button"
      activeOpacity={1}
      onPress={() => inputRef.current?.focus()}
      style={styles.wrapper}
      disabled={disabled}
    >
      <Animated.View style={[styles.tilesRow, length > 6 && styles.tilesRowCompact, rowAnimStyle]}>
        {Array.from({ length }).map((_, idx) => {
          const char = digits[idx] ?? '';
          const isFilled = char.length > 0;
          const isActive = idx === Math.min(digits.length, length - 1) && digits.length < length;
          // Split even-length codes into two groups with a dash, e.g. 123 – 456
          const showDash = length % 2 === 0 && length >= 6 && idx === length / 2;
          return (
            <React.Fragment key={idx}>
            {showDash && (
              <View style={styles.dashWrap}>
                <View style={[styles.dash, { backgroundColor: isDark ? 'rgba(255,255,255,0.3)' : '#a1a1aa' }]} />
              </View>
            )}
            <OtpTile
              char={char}
              isFilled={isFilled}
              isActive={isActive}
              isDark={isDark}
              hasError={hasError}
              accentColor={accentColor}
              compact={length > 6}
            />
            </React.Fragment>
          );
        })}
      </Animated.View>

      <TextInput
        ref={inputRef}
        value={digits}
        onChangeText={(txt) => onChangeText(txt.replace(/[^0-9]/g, '').slice(0, length))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
        importantForAutofill="yes"
        maxLength={length}
        autoFocus={autoFocus}
        editable={!disabled}
        caretHidden
        style={styles.hiddenInput}
      />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    position: 'relative',
    marginTop: 28,
    marginBottom: 22,
  },
  tilesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tile: {
    flex: 1,
    maxWidth: 52,
    height: 58,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tilesRowCompact: {
    gap: 6,
  },
  tileCompact: {
    height: 52,
    borderRadius: 12,
  },
  tileDigitCompact: {
    fontSize: 21,
  },
  dashWrap: {
    width: 14,
    alignItems: 'center',
  },
  dash: {
    width: 9,
    height: 2,
    borderRadius: 1,
  },
  tileDigit: {
    fontSize: 24,
    fontWeight: '600',
  },
  cursorBar: {
    width: 2,
    height: 24,
    borderRadius: 1,
  },
  hiddenInput: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.015,
    color: 'transparent',
    backgroundColor: 'transparent',
    fontSize: 22,
  },
});
