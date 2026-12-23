import React, { useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LogoSpinner } from '../components/common/LogoSpinner';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { Logo3D } from '../components/common/Logo3D';
import { markTermsAccepted, shouldAskForNotifications } from '../lib/first-run';

const SECTIONS: { h: string; p: string }[] = [
  {
    h: 'Your data stays with your class',
    p: 'Your messages, files and timetable are only shared with the classmates and Course Reps in your class. We never sell your data or show you ads.',
  },
  {
    h: "You're in control",
    p: 'Edit your profile, turn off read receipts or your online status, and delete your account and data any time from Settings.',
  },
  {
    h: 'Be kind, share fairly',
    p: 'Keep chats respectful, and only share study materials you have the right to share. You can report messages and people from any chat.',
  },
  {
    h: "The AI tutor isn't your lecturer",
    p: 'AI answers are a study aid and can be wrong. Double-check anything important with your lecturer or course materials.',
  },
];

/** First-run Terms & Privacy summary with a single "I accept" action. */
export default function ConsentScreen() {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);

  const accept = async () => {
    setBusy(true);
    await markTermsAccepted();
    const askNext = await shouldAskForNotifications();
    if (askNext) router.replace('/permissions');
    else if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/dashboard');
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.logoTile}>
          <Logo3D size={56} animated={false} shadow={false} />
        </View>

        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          Terms & privacy
        </Text>

        {SECTIONS.map((s) => (
          <View key={s.h} style={styles.section}>
            <Text style={[styles.h, { color: colors.text }]}>{s.h}</Text>
            <Text style={[styles.p, { color: colors.textMuted }]}>{s.p}</Text>
          </View>
        ))}

        <Text style={[styles.fine, { color: colors.textMuted }]}>
          By tapping I accept, you agree to our{' '}
          <Text
            style={[styles.link, { color: colors.text }]}
            onPress={() => router.push({ pathname: '/legal', params: { doc: 'terms' } })}
          >
            Terms of service
          </Text>{' '}
          and{' '}
          <Text
            style={[styles.link, { color: colors.text }]}
            onPress={() => router.push({ pathname: '/legal', params: { doc: 'privacy' } })}
          >
            Privacy policy
          </Text>
          .
        </Text>
      </ScrollView>

      <View style={[styles.footer, { backgroundColor: colors.background }]}>
        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.btn, { backgroundColor: colors.primary }]}
          onPress={accept}
          disabled={busy}
          activeOpacity={0.86}
        >
          {busy ? (
            <LogoSpinner color={colors.onPrimary} />
          ) : (
            <Text style={[styles.btnText, { color: colors.onPrimary }]}>I accept</Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 24, paddingTop: 28, paddingBottom: 24 },
  logoTile: {
    width: 56,
    height: 56,
    marginBottom: 22,
  },
  logo: { width: '100%', height: '100%' },
  title: { fontSize: 36, fontWeight: '700', letterSpacing: -0.9, marginBottom: 8 },
  section: { marginTop: 24 },
  h: { fontSize: 22, fontWeight: '600', letterSpacing: -0.4, lineHeight: 28, marginBottom: 8 },
  p: { fontSize: 16, lineHeight: 24 },
  fine: { fontSize: 14, lineHeight: 21, marginTop: 30 },
  link: { fontWeight: '600', textDecorationLine: 'underline' },
  footer: { paddingHorizontal: 24, paddingTop: 10, paddingBottom: 10 },
  btn: { height: 56, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 17, fontWeight: '600' },
});
