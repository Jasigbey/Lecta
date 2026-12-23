import React, { useCallback } from 'react';
import { useLogoRefresh } from '../components/common/LogoRefresh';
import { useQuery } from '@tanstack/react-query';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  StatusBar,
  Image,
  RefreshControl,
  Alert,
} from 'react-native';
import { LogoSpinner } from '../components/common/LogoSpinner';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ShieldCheck,
  Edit3,
  Quote,
  ChevronRight,
} from 'lucide-react-native';
import { router } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { SettingsIcon, SettingsTopBar, SettingsTitle } from '../components/settings/SettingsUI';
import { DefaultPersonAvatar } from '../components/common/DefaultPersonAvatar';

import { PressableScale } from '../components/common/PressableScale';
interface Profile {
  id: string;
  email: string;
  full_name: string;
  student_id: string;
  department: string;
  year_level: string;
  role: 'student' | 'rep' | 'lecturer';
  phone_number?: string;
  avatar_url?: string;
  bio?: string;
}

// ─── Query function (outside component) ────────────────────────────────────

async function fetchProfileData(userId: string): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();
  if (error) throw error;
  return data as Profile;
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function ProfileScreen() {
  const { colors, isDarkMode } = useTheme();
  const { user } = useAuth();

  const {
    data: profile,
    isLoading: loading,
    isRefetching: refreshing,
    refetch,
  } = useQuery({
    queryKey: ['profile', user?.id],
    queryFn: () => fetchProfileData(user!.id),
    enabled: !!user,
    staleTime: 1000 * 60 * 5,
  });
  const refresh = useLogoRefresh(refreshing);

  const onRefresh = useCallback(() => { refetch(); }, [refetch]);

  // Generate initials from full name
  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .substring(0, 2)
      .toUpperCase();
  };

  // Role display label
  const getRoleLabel = (role: string) => {
    if (role === 'rep') return 'Course Representative';
    if (role === 'lecturer') return 'Lecturer';
    return 'Student';
  };

  if (loading) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
        <StatusBar barStyle={colors.statusBar} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <LogoSpinner size="large" color={colors.primary} />
          <Text style={{ color: colors.textSecondary, marginTop: 12, fontWeight: '600' }}>
            Loading profile...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />

      <SettingsTopBar actionLabel="Edit" onAction={() => router.push('/edit-profile')} />

      <View style={{ flex: 1 }}>
      <ScrollView
        onScroll={refresh.onScroll}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl {...refresh.refreshProps} refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <SettingsTitle title="Profile" />

        {/* Profile Card Hero */}
        <View style={[styles.heroCard]}>
          <View style={styles.avatarWrap}>
            {profile?.avatar_url ? (
              <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage} />
            ) : (
              <DefaultPersonAvatar size={90} isDarkMode={isDarkMode} />
            )}
            <View style={[styles.verifiedBadge, { backgroundColor: profile?.role === 'rep' ? colors.primary : '#3f9f86' }]}>
              {profile?.role === 'rep'
                ? <ShieldCheck size={14} color="#ffffff" />
                : <ShieldCheck size={14} color="#ffffff" />
              }
            </View>
          </View>

          <Text style={[styles.profileName, { color: colors.text }]}>
            {profile?.full_name || 'Unknown User'}
          </Text>
          <Text style={[styles.profileEmail, { color: colors.textSecondary }]}>
            {profile?.email || user?.email || '—'}
          </Text>

          <View style={[styles.roleTag, profile?.role === 'rep' && styles.roleTagRep]}>
            <Text style={[styles.roleTagText, profile?.role === 'rep' && styles.roleTagTextRep]}>
              {profile?.department || 'Computer Science'} • {getRoleLabel(profile?.role || 'student')}
            </Text>
          </View>

          {profile?.bio ? (
            <View style={[styles.heroBioBox, { backgroundColor: isDarkMode ? '#171717' : '#f6f6f8', borderColor: colors.cardBorder }]}>
              <Quote size={12} color={colors.primary} style={{ marginRight: 6 }} />
              <Text style={[styles.heroBioText, { color: colors.textSecondary }]} numberOfLines={3}>
                {profile.bio}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Non-Editable Credentials Section */}
        <Text style={[styles.sectionHeading, { color: colors.text }]}>Academic credentials</Text>
        <View style={[styles.cardGroup]}>

          {/* Student Name */}
          <View style={styles.infoRow}>
            <SettingsIcon name="profile" color="#e0605a" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Full name</Text>
              <Text style={[styles.infoValue, { color: colors.text }]}>
                {profile?.full_name || '—'}
              </Text>
            </View>
            <View style={styles.lockBadge}>
              <Text style={styles.lockBadgeText}>Fixed</Text>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          {/* Email Address */}
          <View style={styles.infoRow}>
            <SettingsIcon name="mail" color="#3f9f86" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Institutional email</Text>
              <Text style={[styles.infoValue, { color: colors.text }]}>
                {profile?.email || user?.email || '—'}
              </Text>
            </View>
            <View style={styles.lockBadge}>
              <Text style={styles.lockBadgeText}>Fixed</Text>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          {/* Student ID */}
          <View style={styles.infoRow}>
            <SettingsIcon name="hash" color="#5856D6" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Student ID number</Text>
              <Text style={[styles.infoValue, { color: colors.text }]}>
                {profile?.student_id || '—'}
              </Text>
            </View>
            <View style={styles.lockBadge}>
              <Text style={styles.lockBadgeText}>Fixed</Text>
            </View>
          </View>
        </View>

        {/* Academic Details Section */}
        <Text style={[styles.sectionHeading, { color: colors.text }]}>Program & contact</Text>
        <View style={[styles.cardGroup]}>
          {/* Department */}
          <View style={styles.infoRow}>
            <SettingsIcon name="book" color="#d98a4e" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Department</Text>
              <Text style={[styles.infoValue, { color: colors.text }]}>
                {profile?.department || '—'}
              </Text>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          {/* Level / Year */}
          <View style={styles.infoRow}>
            <SettingsIcon name="graduation" color="#8E8E93" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Level / year</Text>
              <Text style={[styles.infoValue, { color: colors.text }]}>
                {profile?.year_level || '—'}
              </Text>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          {/* Role */}
          <View style={styles.infoRow}>
            <SettingsIcon name="users" color="#5b5bd6" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Role</Text>
              <Text style={[styles.infoValue, { color: colors.text }]}>
                {getRoleLabel(profile?.role || 'student')}
              </Text>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          {/* Contact Phone */}
          <View style={styles.infoRow}>
            <SettingsIcon name="phone" color="#3f9f86" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Phone number</Text>
              <Text style={[styles.infoValue, { color: colors.text }]}>
                {profile?.phone_number || 'Not set'}
              </Text>
            </View>
          </View>
        </View>

        {/* Account & Security Shortcuts */}
        <Text style={[styles.sectionHeading, { color: colors.text }]}>Account & security</Text>
        <View style={[styles.cardGroup]}>
          <PressableScale accessibilityRole="button"
            style={styles.actionRow}
            onPress={() => router.push('/change-password')}
            activeOpacity={0.7}
          >
            <SettingsIcon name="lock" color="#d98a4e" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.actionTitle, { color: colors.text }]}>Change Password</Text>
              <Text style={[styles.actionSub, { color: colors.textSecondary }]}>Update your account security password</Text>
            </View>
            <ChevronRight size={18} color={colors.textMuted} />
          </PressableScale>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <PressableScale accessibilityRole="button"
            style={styles.actionRow}
            onPress={() => router.push('/privacy-settings')}
            activeOpacity={0.7}
          >
            <SettingsIcon name="privacy" color="#8E8E93" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.actionTitle, { color: colors.text }]}>Privacy & Permissions</Text>
              <Text style={[styles.actionSub, { color: colors.textSecondary }]}>Manage read receipts, status & DMs</Text>
            </View>
            <ChevronRight size={18} color={colors.textMuted} />
          </PressableScale>
        </View>

        {/* Edit Profile Action Button */}
        <TouchableOpacity accessibilityRole="button"
          style={[styles.editBottomBtn, { backgroundColor: colors.primary, shadowColor: colors.primary }]}
          onPress={() => router.push('/edit-profile')}
          activeOpacity={0.85}
        >
          <Edit3 size={18} color={colors.onPrimary} />
          <Text style={[styles.editBottomText, { color: colors.onPrimary }]}>Edit Profile Details</Text>
        </TouchableOpacity>

        <View style={{ height: 32 }} />
      </ScrollView>
        {refresh.indicator}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { flex: 1 },
  headerTitle: { fontSize: 17, fontWeight: '600' },
  headerSub: { fontSize: 12, fontWeight: '500', marginTop: 1 },

  editHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#171717',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  editHeaderBtnText: { fontSize: 13, fontWeight: '700', color: '#ffffff' },

  content: { paddingHorizontal: 24, paddingTop: 4 },

  heroCard: {
    alignItems: 'center',
    padding: 24,
    borderRadius: 24,
    borderWidth: 1,
    marginBottom: 24,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  avatarWrap: { position: 'relative', marginBottom: 14 },
  avatar: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: '#171717',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 90,
    height: 90,
    borderRadius: 45,
  },
  avatarText: { fontSize: 32, fontWeight: '600', color: '#ffffff' },
  verifiedBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#3f9f86',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#ffffff',
  },

  profileName: { fontSize: 22, fontWeight: '600', marginBottom: 3 },
  profileEmail: { fontSize: 14, fontWeight: '500', marginBottom: 12 },
  roleTag: {
    backgroundColor: '#f4f4f5',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#e5e5e5',
  },
  roleTagRep: {
    backgroundColor: '#171717',
    borderColor: '#171717',
  },
  roleTagText: { fontSize: 12, fontWeight: '600', color: '#171717' },
  roleTagTextRep: { color: '#e5e5e5' },

  heroBioBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    maxWidth: '100%',
  },
  heroBioText: {
    fontSize: 13,
    fontStyle: 'italic',
    lineHeight: 18,
    flex: 1,
  },

  sectionHeading: {
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.3,
    marginTop: 18,
    marginBottom: 4,
  },
  cardGroup: {
    marginBottom: 12,
  },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 40 },

  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 17,
  },
  infoLabel: { fontSize: 13, marginBottom: 2 },
  infoValue: { fontSize: 16.5 },

  lockBadge: {
    backgroundColor: '#f4f4f7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  lockBadgeText: { fontSize: 10, fontWeight: '700', color: '#a1a1aa' },

  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 17,
  },
  actionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  actionSub: {
    fontSize: 12,
    marginTop: 1,
  },

  editBottomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#171717',
    borderRadius: 999,
    paddingVertical: 17,
    marginTop: 4,
    shadowColor: '#171717',
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  editBottomText: { fontSize: 16, fontWeight: '600', color: '#ffffff' },
});

