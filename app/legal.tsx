import React from 'react';
import { View, Text, ScrollView, StyleSheet, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { SettingsTopBar, SettingsTitle } from '../components/settings/SettingsUI';

/**
 * TEMPLATE: this text describes what the app actually does with data, but it has not been reviewed
 * by a lawyer. Replace SUPPORT_EMAIL and have the wording checked before store submission.
 */
const SUPPORT_EMAIL = 'support@lecta.app';
const UPDATED = 'December 2026';

const PRIVACY: { h: string; p: string }[] = [
  { h: 'What we collect', p: 'Your name, university email, student ID, programme and year level, profile photo, the messages, files, voice notes and stickers you send, your timetable and study data, and a push-notification token for your device.' },
  { h: 'How we use it', p: 'To run Echo: show your class timetable, deliver messages and announcements, send notifications, and keep your account secure. We do not sell your data or show ads.' },
  { h: 'Who can see it', p: 'Messages and files are visible to the members of that conversation only. Your profile (name, photo, programme) is visible to classmates. Chat attachments are stored privately and opened with short-lived links.' },
  { h: 'Services we use', p: 'Supabase (database, authentication, file storage), Expo (push notifications and updates), Google Gemini (the AI study helper, called through our server so no key is on your device) and Sentry (crash reports without message content).' },
  { h: 'Your controls', p: 'You can edit your profile, turn read receipts and online status off, mute, block and report people, and delete your account and data any time from Settings > Privacy.' },
  { h: 'Retention', p: 'Data is kept while your account is active. When you delete your account your profile and content are removed, except where we must keep records by law.' },
  { h: 'Contact', p: `Questions or requests: ${SUPPORT_EMAIL}.` },
];

const TERMS: { h: string; p: string }[] = [
  { h: 'Using Echo', p: 'Echo is for students and staff of your institution. Keep your login private and use the app lawfully and respectfully.' },
  { h: 'Your content', p: 'You own what you post, and allow Echo to store and display it to the people you send it to. Do not post content that is illegal, harassing, hateful, sexually explicit, or that infringes someone else\'s rights.' },
  { h: 'Reporting and removal', p: 'You can report messages and people in any chat. We may remove content or suspend accounts that break these terms.' },
  { h: 'Study materials', p: 'Only share materials you have the right to share. AI answers can be wrong, so check important facts with your lecturer or course materials.' },
  { h: 'Availability', p: 'We work to keep Echo running but cannot promise it will always be available or error free.' },
  { h: 'Changes', p: 'We may update these terms. Continuing to use the app means you accept the updated version.' },
];

export default function LegalScreen() {
  const { colors } = useTheme();
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const isTerms = doc === 'terms';
  const sections = isTerms ? TERMS : PRIVACY;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />
      <SettingsTopBar />
      <ScrollView contentContainerStyle={styles.body}>
        <SettingsTitle title={isTerms ? 'Terms of service' : 'Privacy policy'} subtitle={`Last updated ${UPDATED}`} />
        {sections.map((s) => (
          <View key={s.h} style={styles.section}>
            <Text style={[styles.h, { color: colors.text }]}>{s.h}</Text>
            <Text style={[styles.p, { color: colors.textSecondary }]}>{s.p}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { paddingHorizontal: 24, paddingTop: 4, paddingBottom: 48 },
  section: { marginBottom: 22 },
  h: { fontSize: 18, fontWeight: '600', letterSpacing: -0.2, marginBottom: 6 },
  p: { fontSize: 15.5, lineHeight: 23 },
});
