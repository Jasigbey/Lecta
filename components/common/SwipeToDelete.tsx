import React, { useRef } from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { interpolate, Extrapolation, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Trash2 } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';

const ACTION_WIDTH = 92;

interface SwipeToDeleteProps {
  children: React.ReactNode;
  /** Called when the revealed action is tapped. Receives a `close` helper. */
  onDelete: (close: () => void) => void;
  /** Action label, e.g. "Delete" or "Remove". */
  label?: string;
  /** Turn swiping off for rows that can't be deleted. */
  enabled?: boolean;
}

function Action({
  progress,
  label,
  onPress,
}: {
  progress: SharedValue<number>;
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.4, 1], [0, 1, 1], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(progress.value, [0, 1], [0.7, 1], Extrapolation.CLAMP) }],
  }));
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      activeOpacity={0.8}
      onPress={onPress}
      style={[styles.action, { backgroundColor: colors.danger }]}
    >
      <Animated.View style={[styles.actionInner, style]}>
        <Trash2 size={20} color="#ffffff" />
        <Text style={styles.actionText}>{label}</Text>
      </Animated.View>
    </TouchableOpacity>
  );
}

/** Row that reveals a red delete action when swiped left (iOS-style). */
export function SwipeToDelete({ children, onDelete, label = 'Delete', enabled = true }: SwipeToDeleteProps) {
  const ref = useRef<SwipeableMethods>(null);
  if (!enabled) return <>{children}</>;

  const close = () => ref.current?.close();

  return (
    <Swipeable
      ref={ref}
      friction={1.6}
      rightThreshold={ACTION_WIDTH / 2}
      overshootRight={false}
      onSwipeableWillOpen={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})}
      renderRightActions={(progress) => (
        <Action progress={progress} label={label} onPress={() => onDelete(close)} />
      )}
    >
      {children}
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  action: {
    width: ACTION_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionInner: {
    alignItems: 'center',
    gap: 4,
  },
  actionText: {
    color: '#ffffff',
    fontSize: 12.5,
    fontWeight: '600',
  },
});
