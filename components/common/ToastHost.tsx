import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckCircle2, AlertCircle, Info } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { toast, ToastItem } from '../../lib/toast';

const DURATION_MS = 3200;

/** Non-blocking replacement for informational Alert.alert popups. */
export function ToastHost() {
  const insets = useSafeAreaInsets();
  const [item, setItem] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((t: ToastItem | null) => {
    if (timer.current) clearTimeout(timer.current);
    setItem(t);
    if (t) {
      if (t.kind === 'error') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      timer.current = setTimeout(() => setItem(null), DURATION_MS);
    }
  }, []);

  useEffect(() => toast.subscribe(show), [show]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  if (!item) return null;
  const color = item.kind === 'error' ? '#e0605a' : item.kind === 'success' ? '#22c55e' : '#171717';
  const Icon = item.kind === 'error' ? AlertCircle : item.kind === 'success' ? CheckCircle2 : Info;

  return (
    <Animated.View
      key={item.id}
      entering={FadeInUp.duration(180)}
      exiting={FadeOutUp.duration(160)}
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      style={[styles.wrap, { top: insets.top + 8 }]}
    >
      <View style={styles.card}>
        <Icon size={20} color={color} />
        <View style={styles.texts}>
          {item.title ? <Text style={styles.title} numberOfLines={1}>{item.title}</Text> : null}
          <Text style={styles.message} numberOfLines={3}>{item.message}</Text>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, zIndex: 9999, alignItems: 'center' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    maxWidth: 520,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 18,
    backgroundColor: 'rgba(28,28,30,0.96)',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  texts: { flexShrink: 1 },
  title: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  message: { color: 'rgba(255,255,255,0.88)', fontSize: 13.5, lineHeight: 18 },
});
