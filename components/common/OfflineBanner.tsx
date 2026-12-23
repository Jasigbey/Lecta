import React, { useEffect, useState } from 'react';
import { Text, StyleSheet } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WifiOff } from 'lucide-react-native';

/** Small banner that appears while the device has no internet connection. */
export function OfflineBanner() {
  const insets = useSafeAreaInsets();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const unsub = NetInfo.addEventListener((s) => {
      setOffline(s.isConnected === false || s.isInternetReachable === false);
    });
    return unsub;
  }, []);

  if (!offline) return null;
  return (
    <Animated.View
      entering={FadeInDown.duration(180)}
      exiting={FadeOutDown.duration(160)}
      pointerEvents="none"
      accessibilityRole="alert"
      style={[styles.wrap, { bottom: insets.bottom + 72 }]}
    >
      <WifiOff size={14} color="#ffffff" />
      <Text style={styles.text}>You're offline. Messages will send when you reconnect.</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(60,60,67,0.94)',
    zIndex: 9000,
  },
  text: { color: '#ffffff', fontSize: 12.5, fontWeight: '600' },
});
