import React, { useState } from 'react';
import { Image, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LogoSpinner } from '../components/common/LogoSpinner';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Reanimated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { registerForPushNotificationsAsync } from '../lib/notifications';
import { markPermissionsAsked } from '../lib/first-run';

/**
 * Pre-permission explainer: says why reminders help before the OS prompt
 * appears, so students choose with context (and can say "Not now").
 */
export default function PermissionsScreen() {
  const { colors, isDarkMode } = useTheme();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/dashboard');
  };

  const allow = async () => {
    setBusy(true);
    try {
      await registerForPushNotificationsAsync(user?.id);
    } finally {
      await markPermissionsAsked();
      setBusy(false);
      leave();
    }
  };

  const notNow = async () => {
    await markPermissionsAsked();
    leave();
  };

  const phoneScreen = isDarkMode ? '#3a3a6a' : '#c9c3f7';
  const circle = isDarkMode ? 'rgba(255,255,255,0.05)' : '#ecebfb';

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />

      <View style={styles.body}>
        {/* Illustration: a phone with a reminder card floating over it */}
        <Reanimated.View
          entering={FadeInDown.duration(420).reduceMotion(ReduceMotion.System)}
          style={[styles.circle, { backgroundColor: circle }]}
        >
          <Image source={require('../assets/emoji/calendar.png')} style={[styles.floatEmoji, { left: 6, top: 150, transform: [{ rotate: '-14deg' }] }]} />
          <Image source={require('../assets/emoji/megaphone.png')} style={[styles.floatEmoji, { right: 4, top: 168, transform: [{ rotate: '12deg' }] }]} />
          <View style={styles.phone}>
            <View style={[styles.phoneScreen, { backgroundColor: phoneScreen }]}>
              <View style={styles.island} />
            </View>
          </View>
          <View style={[styles.notice, { backgroundColor: colors.card }]}>
            <View style={[styles.noticeIcon, { backgroundColor: colors.lavender }]}>
              <Image source={require('../assets/emoji/alarm.png')} style={styles.noticeEmoji} />
            </View>
            <View style={{ flex: 1, gap: 7 }}>
              <View style={[styles.line, { width: '86%', backgroundColor: colors.lavender }]} />
              <View style={[styles.line, { width: '58%', backgroundColor: colors.lavender }]} />
            </View>
          </View>
        </Reanimated.View>

        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          Never miss a class
        </Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          Get a reminder before lectures and deadlines, and hear about venue changes and new notices from your Course
          Rep straight away.
        </Text>
      </View>

      <View style={styles.footer}>
        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.btn, { backgroundColor: colors.primary }]}
          onPress={allow}
          disabled={busy}
          activeOpacity={0.86}
        >
          {busy ? (
            <LogoSpinner color={colors.onPrimary} />
          ) : (
            <Text style={[styles.btnText, { color: colors.onPrimary }]}>Allow notifications</Text>
          )}
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" onPress={notNow} style={styles.secondary} disabled={busy}>
          <Text style={[styles.secondaryText, { color: colors.textSecondary }]}>Not now</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const CIRCLE = 250;

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30 },
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    overflow: 'hidden',
    alignItems: 'center',
    marginBottom: 40,
  },
  phone: {
    marginTop: 38,
    width: 150,
    height: 260,
    borderRadius: 30,
    backgroundColor: '#18181b',
    padding: 6,
  },
  phoneScreen: { flex: 1, borderRadius: 24, alignItems: 'center' },
  island: { width: 44, height: 13, borderRadius: 7, backgroundColor: '#18181b', marginTop: 8 },
  notice: {
    position: 'absolute',
    top: 98,
    left: 18,
    right: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    shadowColor: '#1e1e3c',
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  noticeIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  noticeEmoji: { width: 26, height: 26 },
  floatEmoji: { position: 'absolute', width: 62, height: 62 },
  line: { height: 7, borderRadius: 4 },
  title: { fontSize: 30, fontWeight: '700', letterSpacing: -0.7, textAlign: 'center' },
  subtitle: { fontSize: 16, lineHeight: 24, textAlign: 'center', marginTop: 12 },
  footer: { paddingHorizontal: 24, paddingBottom: 6 },
  btn: { height: 56, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 17, fontWeight: '600' },
  secondary: { alignSelf: 'center', paddingVertical: 14 },
  secondaryText: { fontSize: 15.5, fontWeight: '500' },
});
