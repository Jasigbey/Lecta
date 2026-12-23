import React, { useState, useCallback, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  StyleSheet,
  StatusBar,
  Image,
  Alert,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Switch,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  LogOut,
  ChevronRight,
  Bell,
  Moon,
  UserRound,
  Lock,
  Shield,
  LifeBuoy,
  Info,
  Compass,
  GraduationCap,
  HardDrive,
  Archive,
  Share2,
  Trophy,
  Flame,
  Zap,
} from 'lucide-react-native';
import { router, useFocusEffect } from 'expo-router';
import { useTheme, softCardStyle } from '../../context/ThemeContext';
import { SettingsRow } from '../../components/settings/SettingsUI';
import { useTour } from '../../context/TourContext';
import { ClassAccessModal } from '../../components/common/ClassAccessModal';
import Constants from 'expo-constants';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import { ThemeToggleSwitch } from '../../components/common/ThemeToggleSwitch';
import { PopoverAnchor, getAnchorFromEvent } from '../../components/common/GlassActionModal';
import { ConfirmSheet } from '../../components/common/ConfirmSheet';
import { DefaultPersonAvatar } from '../../components/common/DefaultPersonAvatar';

import { safeStorage } from '../../lib/storage';
import { cancelAllScheduledNotifications } from '../../lib/notifications';
import { log } from '../../lib/logger';

import { PressableScale } from '../../components/common/PressableScale';
const APP_NAME = Constants.expoConfig?.name ?? 'Echo';
const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

async function fetchUserProfile(userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();
  if (error) throw error;
  return data;
}

export default function SettingsScreen() {
  const queryClient = useQueryClient();
  const [notifications, setNotifications] = useState(true);
  const { isDarkMode, toggleDarkMode, colors } = useTheme();
  const { start: startTour } = useTour();
  const { user, logout } = useAuth();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [confirmAnchor, setConfirmAnchor] = useState<PopoverAnchor | null>(null);

  const notifKey = `@lecta_notifications_enabled_${user?.id || 'guest'}`;

  // Shared profile query cached across the app for instant loading
  const { data: profile } = useQuery({
    queryKey: ['profile', user?.id],
    queryFn: () => fetchUserProfile(user!.id),
    enabled: !!user?.id,
    staleTime: 1000 * 60 * 5,
  });

  const loadNotificationsPreference = useCallback(async () => {
    try {
      const stored = await safeStorage.getItem(notifKey);
      if (stored !== null) {
        setNotifications(stored === 'true');
      }
    } catch (e) {
      log.error('Error reading notifications preference:', e);
    }
  }, [notifKey]);

  const handleToggleNotifications = async (value: boolean) => {
    setNotifications(value);
    try {
      await safeStorage.setItem(notifKey, value ? 'true' : 'false');
      if (!value) {
        await cancelAllScheduledNotifications();
      }
    } catch (e) {
      log.error('Error saving notifications preference:', e);
    }
  };

  useEffect(() => {
    loadNotificationsPreference();
  }, [loadNotificationsPreference]);

  useFocusEffect(
    useCallback(() => {
      loadNotificationsPreference();
    }, [loadNotificationsPreference])
  );

  const handleSignOut = (anchor?: PopoverAnchor | null) => {
    setConfirmAnchor(anchor ?? null);
    setConfirmSignOut(true);
  };

  const executeSignOut = async () => {
    setConfirmSignOut(false);
    await logout();
    queryClient.clear();
    setTimeout(() => {
      router.replace('/login');
    }, 50);
  };

  const getInitials = (name: string) => {
    if (!name) return '??';
    return name.split(' ').map((n) => n[0]).join('').substring(0, 2).toUpperCase();
  };

  const softCard = softCardStyle(colors, isDarkMode);
  const [classModalVisible, setClassModalVisible] = useState(false);
  const cohortCode: string | undefined = user?.user_metadata?.cohort_code;

  const handleInvite = () => {
    Share.share({
      message: `I'm using ${APP_NAME} for my timetable, class notices and study files. Ask our Course Rep for the class code and join us!`,
    }).catch(() => {});
  };
  const displayName = profile?.full_name || user?.user_metadata?.full_name || 'Echo User';
  const firstName = String(displayName).split(' ')[0];

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={colors.statusBar} />

      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
          <View style={styles.content}>
            {/* Large title + bell */}
            <View style={styles.titleRow}>
              <Text style={[styles.headerTitle, { color: colors.text }]}>Settings</Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Notifications"
                onPress={() => router.push('/notifications')}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Bell size={26} color={colors.text} strokeWidth={1.6} />
              </TouchableOpacity>
            </View>

            {/* Profile row */}
            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.profileRow, { borderBottomColor: colors.divider }]}
              activeOpacity={0.7}
              onPress={() => router.push('/profile')}
            >
              {profile?.avatar_url ? (
                <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage} />
              ) : (
                <DefaultPersonAvatar size={62} isDarkMode={isDarkMode} />
              )}
              <View style={styles.profileInfo}>
                <Text style={[styles.profileName, { color: colors.text }]} numberOfLines={1}>
                  {firstName}
                </Text>
                <Text style={[styles.profileSub, { color: colors.textMuted }]} numberOfLines={1}>
                  Show profile
                </Text>
              </View>
              <ChevronRight size={20} color={colors.text} strokeWidth={1.8} />
            </TouchableOpacity>

            {/* Study & compete */}
            <PressableScale
              accessibilityRole="button"
              style={[styles.promoCard, softCard]}
              activeOpacity={0.9}
              onPress={() => router.push('/study')}
            >
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[styles.promoTitle, { color: colors.text }]}>Study & compete</Text>
                <Text style={[styles.promoSub, { color: colors.textSecondary }]}>
                  Quick lessons from your courses. Keep a streak and climb your class leaderboard.
                </Text>
              </View>
              {/* Small composed illustration */}
              <View style={styles.promoArt}>
                <View style={[styles.promoBlob, { backgroundColor: colors.lavender }]}>
                  <Trophy size={30} color={colors.lavenderText} strokeWidth={1.8} />
                </View>
                <View style={[styles.promoBlobSmall, { backgroundColor: colors.peach }]}>
                  <Flame size={18} color={colors.peachText} fill={colors.peachText} strokeWidth={2} />
                </View>
                <View style={[styles.promoBlobTiny, { backgroundColor: colors.mint }]}>
                  <Zap size={13} color={colors.mintText} fill={colors.mintText} strokeWidth={2.2} />
                </View>
              </View>
            </PressableScale>

            {/* Your class */}
            <Text style={[styles.sectionHeading, { color: colors.text }]}>Your class</Text>
            <SettingsRow colors={colors}
              icon={GraduationCap}
              label={cohortCode ? 'Class code' : 'Join a class'}
              sub={
                cohortCode
                  ? `${cohortCode}${profile?.department ? ` · ${profile.department}` : ''}`
                  : 'Enter the code from your Course Rep'
              }
              last
              onPress={() => setClassModalVisible(true)}
              trailing={
                <Text style={[styles.rowAction, { color: colors.text }]}>{cohortCode ? 'Change' : 'Join'}</Text>
              }
            />

            {/* Account */}
            <Text style={[styles.sectionHeading, { color: colors.text }]}>Account</Text>
            <SettingsRow colors={colors} icon={UserRound} label="Personal information" onPress={() => router.push('/edit-profile')} />
            <SettingsRow colors={colors} icon={Lock} label="Login & security" onPress={() => router.push('/change-password')} />
            <SettingsRow colors={colors} icon={Shield} label="Privacy & data" last onPress={() => router.push('/privacy-settings')} />

            {/* Preferences */}
            <Text style={[styles.sectionHeading, { color: colors.text }]}>Preferences</Text>
            <SettingsRow colors={colors}
              icon={Bell}
              label="Notifications"
              sub="Class reminders, notices and messages"
              trailing={
                <Switch
                  value={notifications}
                  onValueChange={handleToggleNotifications}
                  trackColor={{ false: isDarkMode ? '#3f3f46' : '#e4e4e7', true: colors.mintText }}
                  thumbColor="#ffffff"
                />
              }
            />
            <SettingsRow colors={colors}
              icon={Moon}
              label="Dark mode"
              last
              trailing={<ThemeToggleSwitch value={isDarkMode} onValueChange={toggleDarkMode} />}
            />

            {/* Content */}
            <Text style={[styles.sectionHeading, { color: colors.text }]}>Content</Text>
            <SettingsRow colors={colors} icon={HardDrive} label="Course materials & downloads" onPress={() => router.push('/documents')} />
            <SettingsRow colors={colors} icon={Archive} label="Archived chats" last onPress={() => router.push('/archived-chats')} />

            {/* Support */}
            <Text style={[styles.sectionHeading, { color: colors.text }]}>Support</Text>
            <SettingsRow colors={colors}
              icon={Compass}
              label="Take the tour"
              sub="A quick walkthrough of the app"
              onPress={() => {
                router.navigate('/(tabs)/dashboard');
                setTimeout(() => startTour(), 500);
              }}
            />
            <SettingsRow colors={colors} icon={LifeBuoy} label="Help & feedback" onPress={() => router.push('/help-feedback')} />
            <SettingsRow colors={colors} icon={Share2} label="Invite classmates" onPress={handleInvite} />
            <SettingsRow colors={colors} icon={Info} label="About Echo" last onPress={() => router.push('/about')} />

            {/* Log out */}
            <TouchableOpacity
              accessibilityRole="button"
              style={styles.logoutBtn}
              activeOpacity={0.6}
              onPress={(e) => handleSignOut(getAnchorFromEvent(e))}
            >
              <Text style={[styles.logoutText, { color: colors.text }]}>Log out</Text>
            </TouchableOpacity>

            <Text style={[styles.versionText, { color: colors.textMuted }]}>
              {APP_NAME} · Version {APP_VERSION}
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>

      <ClassAccessModal
        visible={classModalVisible}
        onClose={() => setClassModalVisible(false)}
        onSuccess={() => {
          queryClient.invalidateQueries();
        }}
        userId={user?.id}
      />

      <ConfirmSheet
        visible={confirmSignOut}
        title="Log out?"
        paragraphs={["You'll need to sign in again to see your classes, chats and files."]}
        confirmLabel="Log out"
        destructive={false}
        icon={<LogOut size={24} color={colors.lavenderText} />}
        onConfirm={executeSignOut}
        onClose={() => setConfirmSignOut(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollView: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingTop: 18,
    paddingBottom: 130,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 22,
  },
  headerTitle: {
    fontSize: 32,
    fontWeight: '600',
    letterSpacing: -0.6,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingBottom: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 26,
  },
  avatarImage: { width: 62, height: 62, borderRadius: 31 },
  profileInfo: { flex: 1 },
  profileName: { fontSize: 18, fontWeight: '500' },
  profileSub: { fontSize: 14.5, marginTop: 2 },
  promoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    paddingVertical: 20,
    paddingLeft: 20,
    paddingRight: 16,
    marginBottom: 34,
  },
  promoTitle: { fontSize: 18, fontWeight: '600', letterSpacing: -0.2, marginBottom: 6 },
  promoSub: { fontSize: 14.5, lineHeight: 20 },
  promoArt: { width: 96, height: 80 },
  promoBlob: {
    position: 'absolute',
    right: 10,
    top: 4,
    width: 64,
    height: 64,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-8deg' }],
  },
  promoBlobSmall: {
    position: 'absolute',
    left: 2,
    bottom: 0,
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '10deg' }],
  },
  promoBlobTiny: {
    position: 'absolute',
    right: 0,
    bottom: 2,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeading: {
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  logoutBtn: {
    alignSelf: 'flex-start',
    marginTop: 30,
    paddingVertical: 6,
  },
  rowAction: {
    fontSize: 15.5,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  versionText: {
    fontSize: 13,
    marginTop: 18,
  },
  logoutText: {
    fontSize: 16.5,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
});
