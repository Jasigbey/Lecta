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
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  LogOut,
  ChevronRight,
  Trash2,
  X,
  CheckCircle2,
  GraduationCap,
  Share2,
  KeyRound,
  Sparkles,
} from 'lucide-react-native';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import { IosSquircleIcon } from '../../components/common/IosSquircleIcon';
import { GlassActionModal, PopoverAnchor, getAnchorFromEvent } from '../../components/common/GlassActionModal';
import { validateCohortAccessCode, applyCohortAccessCode, CohortInfo } from '../../lib/access-codes';

import { safeStorage } from '../../lib/storage';
import { cancelAllScheduledNotifications } from '../../lib/notifications';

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
  const { user, logout, role } = useAuth();
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmMode, setConfirmMode] = useState<'signout' | 'delete' | null>(null);
  const [confirmAnchor, setConfirmAnchor] = useState<PopoverAnchor | null>(null);
  const [accountDeletedOpen, setAccountDeletedOpen] = useState(false);

  // Class Access Code state
  const [changeCodeModalVisible, setChangeCodeModalVisible] = useState(false);
  const [newCodeInput, setNewCodeInput] = useState('');
  const [newCodeLoading, setNewCodeLoading] = useState(false);
  const [newCodeError, setNewCodeError] = useState<string | null>(null);
  const [newCodeSuccess, setNewCodeSuccess] = useState(false);
  const [matchedCohort, setMatchedCohort] = useState<CohortInfo | null>(null);

  const handleShareClassCode = async () => {
    const code =
      (user?.user_metadata?.cohort_code as string) ||
      (profile?.department?.includes('Law')
        ? 'LAW-300'
        : profile?.department?.includes('Eng')
        ? 'ENG-200'
        : profile?.department?.includes('Med')
        ? 'MED-400'
        : profile?.department?.includes('Computing') || profile?.department?.includes('Computer')
        ? 'CS-300'
        : 'LECTA-2026');
    const prog = profile?.department || 'Classroom';
    try {
      await Share.share({
        message: `Join our ${prog} classroom on Lecta! Download the app and enter class access code "${code}" to sync your timetable and course notices.`,
        title: `Join ${prog} on Lecta`,
      });
    } catch (err) {
      console.error('Error sharing code:', err);
    }
  };

  const handleNewCodeChange = async (val: string) => {
    const normalized = val.toUpperCase().replace(/\s+/g, '-');
    setNewCodeInput(normalized);
    setNewCodeError(null);

    if (normalized.length >= 3) {
      const res = await validateCohortAccessCode(normalized);
      if (res.valid && res.cohort) {
        setMatchedCohort(res.cohort);
      } else {
        setMatchedCohort(null);
      }
    } else {
      setMatchedCohort(null);
    }
  };

  const handleApplyNewCode = async () => {
    if (!newCodeInput.trim()) {
      setNewCodeError('Please enter a valid class code.');
      return;
    }

    setNewCodeLoading(true);
    setNewCodeError(null);

    const res = await validateCohortAccessCode(newCodeInput);
    if (!res.valid || !res.cohort) {
      setNewCodeLoading(false);
      setNewCodeError(res.error || 'Invalid code.');
      return;
    }

    if (user?.id) {
      const applyRes = await applyCohortAccessCode(user.id, res.cohort);
      if (!applyRes.success) {
        setNewCodeLoading(false);
        setNewCodeError(applyRes.error || 'Failed to update cohort.');
        return;
      }
      queryClient.invalidateQueries({ queryKey: ['profile', user.id] });
      queryClient.invalidateQueries({ queryKey: ['timetable'] });
      queryClient.invalidateQueries({ queryKey: ['calendarEvents'] });
      queryClient.invalidateQueries({ queryKey: ['recentFiles'] });
      queryClient.invalidateQueries({ queryKey: ['announcementsPreview'] });
      queryClient.invalidateQueries({ queryKey: ['upcomingEvents'] });
      queryClient.invalidateQueries({ queryKey: ['courseMaterials'] });
    }

    setNewCodeSuccess(true);
    setNewCodeLoading(false);

    setTimeout(() => {
      setChangeCodeModalVisible(false);
    }, 1500);
  };

  const finishAccountDeletion = async () => {
    setAccountDeletedOpen(false);
    await logout();
    router.replace('/login');
  };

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
      console.error('Error reading notifications preference:', e);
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
      console.error('Error saving notifications preference:', e);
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
    setConfirmMode('signout');
  };

  const executeSignOut = async () => {
    await logout();
    router.replace('/login');
  };

  const handleDeleteAccount = (anchor?: PopoverAnchor | null) => {
    if (!user) return;
    setConfirmAnchor(anchor ?? null);
    setConfirmMode('delete');
  };

  const executeDeleteAccount = async () => {
    if (!user) return;
    try {
      setIsDeleting(true);

      // 1. Invoke Edge Function to permanently erase auth user & public records (Apple 5.1.1(v) compliance)
      let deletedRemotely = false;
      try {
        const { data: edgeData, error: edgeError } = await supabase.functions.invoke('delete-account');
        if (!edgeError && edgeData?.success) {
          deletedRemotely = true;
        }
      } catch (_) {}

      if (!deletedRemotely) {
        // Fallback: delete user records from Supabase public tables
        await supabase.from('notifications').delete().eq('user_id', user.id);
        await supabase.from('chat_participants').delete().eq('user_id', user.id);
        await supabase.from('feedback').delete().eq('user_id', user.id);
        await supabase.from('profiles').delete().eq('id', user.id);
      }

      // 2. Clear local storage keys for this user
      await safeStorage.removeItem(`@lecta_privacy_settings_${user.id}`);
      await safeStorage.removeItem(`@lecta_notifications_enabled_${user.id}`);
      await safeStorage.removeItem(`@lecta_read_notifications_${user.id}`);
      await safeStorage.removeItem(`@lecta_deleted_notifications_${user.id}`);
      await safeStorage.removeItem(`@lecta_push_token_${user.id}`);

      // 3. Clear scheduled notifications
      await cancelAllScheduledNotifications();

      setIsDeleting(false);
      setAccountDeletedOpen(true);
    } catch (err: any) {
      setIsDeleting(false);
      console.error('Delete account error:', err);
      Alert.alert('Error', err.message || 'Could not delete account. Please try again.');
    }
  };

  const getInitials = (name: string) => {
    if (!name) return '??';
    return name.split(' ').map((n) => n[0]).join('').substring(0, 2).toUpperCase();
  };

  return (
    <SafeAreaView style={[styles.container, isDarkMode && styles.darkContainer]} edges={['top']}>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          {/* Header */}
          <Text style={[styles.headerTitle, isDarkMode && styles.darkText]}>Settings</Text>

          {/* User Profile Card */}
          <TouchableOpacity
            style={[styles.profileCard, isDarkMode && styles.darkCard]}
            activeOpacity={0.85}
            onPress={() => router.push('/profile')}
          >
            <View style={styles.avatarWrap}>
              {profile?.avatar_url ? (
                <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage} />
              ) : (
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{getInitials(profile?.full_name || user?.user_metadata?.full_name)}</Text>
                </View>
              )}
            </View>
            <View style={styles.profileInfo}>
              <Text style={[styles.profileName, isDarkMode && styles.darkText]}>
                {profile?.full_name || user?.user_metadata?.full_name || 'Lecta User'}
              </Text>
              <Text style={[styles.profileEmail, isDarkMode && styles.darkSubtext]}>
                {profile?.email || user?.email || '—'}
              </Text>
              <Text style={styles.profileRole}>
                {profile?.department ? `${profile.department} • ${profile.year_level || ''}` : 'Student Profile'}
              </Text>
            </View>
            <ChevronRight size={20} color={isDarkMode ? '#64748b' : '#94a3b8'} />
          </TouchableOpacity>

          {/* Section: Preferences */}
          <Text style={styles.sectionHeading}>PREFERENCES</Text>
          <View style={[styles.cardGroup, isDarkMode && styles.darkCard]}>
            <View style={styles.settingRow}>
              <IosSquircleIcon name="bell" color="#FF3B30" />
              <Text style={[styles.settingLabel, isDarkMode && styles.darkText]}>Notifications</Text>
              <Switch
                value={notifications}
                onValueChange={handleToggleNotifications}
                trackColor={{ false: '#cbd5e1', true: colors.primary }}
                thumbColor="#ffffff"
              />
            </View>

            <View style={[styles.divider, isDarkMode && styles.darkDivider]} />

            <View style={styles.settingRow}>
              <IosSquircleIcon name="appearance" color="#0A84FF" />
              <Text style={[styles.settingLabel, isDarkMode && styles.darkText]}>Dark Mode</Text>
              <Switch
                value={isDarkMode}
                onValueChange={toggleDarkMode}
                trackColor={{ false: '#cbd5e1', true: colors.primary }}
                thumbColor="#ffffff"
              />
            </View>

          </View>

          {/* Section: Classroom & Programme */}
          <Text style={styles.sectionHeading}>PROGRAMME & CLASSROOM</Text>
          <View style={[styles.cardGroup, isDarkMode && styles.darkCard]}>
            <View style={styles.settingRow}>
              <IosSquircleIcon name="graduation" color="#0A84FF" />
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={[styles.settingLabel, isDarkMode && styles.darkText]}>Programme of Study</Text>
                <Text style={{ fontSize: 13, color: isDarkMode ? '#94a3b8' : '#64748b', marginTop: 2 }}>
                  {profile?.department || 'General Campus'}
                </Text>
              </View>
              <View style={[styles.levelBadge, { backgroundColor: isDarkMode ? 'rgba(59, 130, 246, 0.18)' : '#eff6ff' }]}>
                <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
                  {profile?.year_level || 'Active'}
                </Text>
              </View>
            </View>

            {/* If Rep: Show Class Code with One-Tap Share */}
            {role === 'rep' && (
              <>
                <View style={[styles.divider, isDarkMode && styles.darkDivider]} />
                <View style={[styles.settingRow, { paddingVertical: 14 }]}>
                  <IosSquircleIcon name="sparkles" color="#30D158" />
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={[styles.settingLabel, isDarkMode && styles.darkText]}>Class Invitation Code</Text>
                    <Text style={{ fontSize: 12, color: isDarkMode ? '#94a3b8' : '#64748b', marginTop: 2 }}>
                      Share this code with your classmates to join your timetable
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.shareCodeBtn, { backgroundColor: colors.primary }]}
                    onPress={handleShareClassCode}
                    activeOpacity={0.8}
                  >
                    <Share2 size={14} color="#ffffff" />
                    <Text style={styles.shareCodeBtnText}>Share Code</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            <View style={[styles.divider, isDarkMode && styles.darkDivider]} />
            <TouchableOpacity
              style={styles.settingRowBtn}
              activeOpacity={0.7}
              onPress={() => {
                setNewCodeInput('');
                setMatchedCohort(null);
                setNewCodeError(null);
                setNewCodeSuccess(false);
                setChangeCodeModalVisible(true);
              }}
            >
              <IosSquircleIcon name="privacy" color="#8E8E93" />
              <Text style={[styles.settingLabel, isDarkMode && styles.darkText]}>Switch Class / Enter Code</Text>
              <ChevronRight size={18} color={isDarkMode ? '#64748b' : '#94a3b8'} />
            </TouchableOpacity>
          </View>

          {/* Section: Account & Security */}
          <Text style={styles.sectionHeading}>ACCOUNT & SECURITY</Text>
          <View style={[styles.cardGroup, isDarkMode && styles.darkCard]}>
            <TouchableOpacity style={styles.settingRowBtn} activeOpacity={0.7} onPress={() => router.push('/edit-profile')}>
              <IosSquircleIcon name="profile" color="#30D158" />
              <Text style={[styles.settingLabel, isDarkMode && styles.darkText]}>Edit Profile</Text>
              <ChevronRight size={18} color={isDarkMode ? '#64748b' : '#94a3b8'} />
            </TouchableOpacity>

            <View style={[styles.divider, isDarkMode && styles.darkDivider]} />

            <TouchableOpacity style={styles.settingRowBtn} activeOpacity={0.7} onPress={() => router.push('/change-password')}>
              <IosSquircleIcon name="lock" color="#FF9F0A" />
              <Text style={[styles.settingLabel, isDarkMode && styles.darkText]}>Change Password</Text>
              <ChevronRight size={18} color={isDarkMode ? '#64748b' : '#94a3b8'} />
            </TouchableOpacity>

            <View style={[styles.divider, isDarkMode && styles.darkDivider]} />

            <TouchableOpacity style={styles.settingRowBtn} activeOpacity={0.7} onPress={() => router.push('/privacy-settings')}>
              <IosSquircleIcon name="privacy" color="#8E8E93" />
              <Text style={[styles.settingLabel, isDarkMode && styles.darkText]}>Privacy Settings</Text>
              <ChevronRight size={18} color={isDarkMode ? '#64748b' : '#94a3b8'} />
            </TouchableOpacity>
          </View>

          {/* Section: Support */}
          <Text style={styles.sectionHeading}>SUPPORT & DISCOVERY</Text>
          <View style={[styles.cardGroup, isDarkMode && styles.darkCard]}>
            <TouchableOpacity style={styles.settingRowBtn} activeOpacity={0.7} onPress={() => router.push('/')}>
              <IosSquircleIcon name="sparkles" color="#BF5AF2" />
              <Text style={[styles.settingLabel, isDarkMode && styles.darkText]}>App Tour & Onboarding</Text>
              <ChevronRight size={18} color={isDarkMode ? '#64748b' : '#94a3b8'} />
            </TouchableOpacity>

            <View style={[styles.divider, isDarkMode && styles.darkDivider]} />

            <TouchableOpacity style={styles.settingRowBtn} activeOpacity={0.7} onPress={() => router.push('/help-feedback')}>
              <IosSquircleIcon name="help" color="#32ADE6" />
              <Text style={[styles.settingLabel, isDarkMode && styles.darkText]}>Help & Feedback</Text>
              <ChevronRight size={18} color={isDarkMode ? '#64748b' : '#94a3b8'} />
            </TouchableOpacity>
          </View>

          {/* Danger Zone: Account Management */}
          <Text style={[styles.sectionHeading, { color: '#dc2626' }]}>Delete Account</Text>
          <View style={[styles.cardGroup, isDarkMode && styles.darkCard, { borderColor: isDarkMode ? '#451a1a' : '#fee2e2' }]}>
            <TouchableOpacity
              style={styles.settingRowBtn}
              activeOpacity={0.7}
              onPress={(e) => handleDeleteAccount(getAnchorFromEvent(e))}
              disabled={isDeleting}
            >
              <IosSquircleIcon name="delete" color="#FF3B30" loading={isDeleting} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.settingLabel, { color: '#dc2626', fontWeight: '700' }]}>
                  {isDeleting ? 'Deleting Account...' : 'Delete Account'}
                </Text>
                <Text style={{ fontSize: 11, color: isDarkMode ? '#94a3b8' : '#64748b', marginTop: 1 }}>
                  Permanently remove your account and all data
                </Text>
              </View>
              <ChevronRight size={18} color="#dc2626" />
            </TouchableOpacity>
          </View>

          {/* Sign Out */}
          <TouchableOpacity
            style={[styles.signOutBtn, isDarkMode && styles.darkSignOutBtn]}
            activeOpacity={0.8}
            onPress={(e) => handleSignOut(getAnchorFromEvent(e))}
          >
            <LogOut size={20} color="#dc2626" />
            <Text style={styles.signOutText}>Sign Out</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <GlassActionModal
        visible={!!confirmMode}
        anchor={confirmAnchor}
        onClose={() => setConfirmMode(null)}
        previewTitle={confirmMode === 'signout' ? 'Sign Out' : 'Delete Account Permanently'}
        previewSubtitle={
          confirmMode === 'signout'
            ? 'Are you sure you want to sign out of Lecta?'
            : 'All your profile data, bookmarks, tasks, and message history will be permanently deleted.'
        }
        actions={
          confirmMode === 'signout'
            ? [
                {
                  key: 'signout',
                  label: 'Sign Out',
                  destructive: true,
                  icon: <LogOut size={19} color="#ef4444" />,
                  onPress: executeSignOut,
                },
                {
                  key: 'cancel',
                  label: 'Cancel',
                  dividerBefore: true,
                  icon: <X size={19} color={colors.textSecondary} />,
                  onPress: () => setConfirmMode(null),
                },
              ]
            : confirmMode === 'delete'
            ? [
                {
                  key: 'delete',
                  label: 'Delete My Account',
                  destructive: true,
                  icon: <Trash2 size={19} color="#ef4444" />,
                  onPress: executeDeleteAccount,
                },
                {
                  key: 'cancel',
                  label: 'Cancel',
                  dividerBefore: true,
                  icon: <X size={19} color={colors.textSecondary} />,
                  onPress: () => setConfirmMode(null),
                },
              ]
            : []
        }
      />
      <GlassActionModal
        visible={accountDeletedOpen}
        anchor={confirmAnchor}
        onClose={finishAccountDeletion}
        previewTitle="Account Deleted"
        previewSubtitle="Your account and all associated data have been permanently removed."
        actions={[
          {
            key: 'done',
            label: 'Done',
            icon: <CheckCircle2 size={19} color="#10b981" />,
            onPress: finishAccountDeletion,
          },
        ]}
      />

      {/* ── SWITCH / ENTER CLASS CODE MODAL ── */}
      <Modal visible={changeCodeModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View
            style={[
              styles.codeModalCard,
              { backgroundColor: isDarkMode ? '#18181b' : '#ffffff', borderColor: isDarkMode ? '#27272a' : '#e2e8f0' },
            ]}
          >
            <View style={{ width: '100%', alignItems: 'center' }}>
              <View style={[styles.codeIconWrap, { backgroundColor: isDarkMode ? '#1e3a8a35' : '#eff6ff' }]}>
                <GraduationCap size={30} color={colors.primary} />
              </View>
              <Text style={[styles.codeModalTitle, { color: isDarkMode ? '#ffffff' : '#0f172a' }]}>
                Enter Class Access Code
              </Text>
              <Text style={[styles.codeModalSub, { color: isDarkMode ? '#a1a1aa' : '#64748b' }]}>
                Join a different programme of study or update your classroom cohort.
              </Text>
            </View>

            {newCodeError && (
              <View style={[styles.codeErrorBanner, { backgroundColor: isDarkMode ? '#450a0a' : '#fef2f2' }]}>
                <Text style={{ color: '#ef4444', fontSize: 13, fontWeight: '600' }}>{newCodeError}</Text>
              </View>
            )}

            {newCodeSuccess ? (
              <View style={{ width: '100%', alignItems: 'center', marginVertical: 14 }}>
                <CheckCircle2 size={36} color="#10b981" />
                <Text style={{ fontSize: 16, fontWeight: '700', color: '#10b981', marginTop: 8 }}>
                  Joined {matchedCohort?.programmeName || 'Classroom'}!
                </Text>
              </View>
            ) : (
              <>
                <View style={[styles.codeInputRow, { backgroundColor: isDarkMode ? '#171717' : '#f8faff', borderColor: matchedCohort ? '#10b981' : (isDarkMode ? '#27272a' : '#dde5f0') }]}>
                  <KeyRound size={18} color={matchedCohort ? '#10b981' : colors.textMuted} />
                  <TextInput
                    style={[styles.codeInput, { color: isDarkMode ? '#ffffff' : '#0f172a' }]}
                    placeholder="e.g. LAW-300 or ENG-200"
                    placeholderTextColor={isDarkMode ? '#737373' : '#94a3b8'}
                    value={newCodeInput}
                    onChangeText={handleNewCodeChange}
                    autoCapitalize="characters"
                    autoCorrect={false}
                  />
                  {matchedCohort && <CheckCircle2 size={18} color="#10b981" />}
                </View>

                {matchedCohort && (
                  <View style={[styles.cohortBadge, { backgroundColor: isDarkMode ? '#064e3b35' : '#ecfdf5' }]}>
                    <Sparkles size={14} color="#10b981" />
                    <Text style={{ color: isDarkMode ? '#6ee7b7' : '#047857', fontSize: 12, fontWeight: '700' }}>
                      {matchedCohort.programmeName} • {matchedCohort.yearLevel}
                    </Text>
                  </View>
                )}

                <TouchableOpacity
                  style={[styles.submitCodeBtn, { backgroundColor: colors.primary }]}
                  onPress={handleApplyNewCode}
                  disabled={newCodeLoading}
                  activeOpacity={0.85}
                >
                  {newCodeLoading ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.submitCodeBtnText}>Apply Code</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={{ marginTop: 12, padding: 6 }}
                  onPress={() => setChangeCodeModalVisible(false)}
                >
                  <Text style={{ color: isDarkMode ? '#a1a1aa' : '#64748b', fontSize: 13, fontWeight: '600' }}>
                    Cancel
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  darkContainer: {
    backgroundColor: '#000000',
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 110,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0f172a',
    marginBottom: 20,
  },
  darkText: {
    color: '#ffffff',
  },
  darkSubtext: {
    color: '#a3a3a3',
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 24,
    gap: 14,
    shadowColor: '#64748b',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  darkCard: {
    backgroundColor: '#121212',
    borderColor: '#262626',
  },
  avatarWrap: { position: 'relative' },
  avatarImage: {
    width: 60,
    height: 60,
    borderRadius: 30,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#2563eb',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#ffffff',
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0f172a',
  },
  profileEmail: {
    fontSize: 13,
    color: '#64748b',
    marginTop: 2,
  },
  profileRole: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2563eb',
    marginTop: 4,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '800',
    color: '#94a3b8',
    letterSpacing: 1.2,
    marginBottom: 10,
    marginLeft: 4,
  },
  cardGroup: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 20,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    gap: 14,
  },
  settingRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    gap: 14,
  },
  settingLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#1e293b',
  },
  divider: {
    height: 1,
    backgroundColor: '#f1f5f9',
  },
  darkDivider: {
    backgroundColor: '#1f1f1f',
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fef2f2',
    borderRadius: 20,
    paddingVertical: 16,
    gap: 10,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  darkSignOutBtn: {
    backgroundColor: '#450a0a',
    borderColor: '#7f1d1d',
  },
  signOutText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#dc2626',
  },
  levelBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  shareCodeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  shareCodeBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  codeModalCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 24,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 20,
  },
  codeIconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  codeModalTitle: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 6,
    textAlign: 'center',
  },
  codeModalSub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  codeErrorBanner: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    width: '100%',
    marginBottom: 10,
  },
  codeInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 52,
    width: '100%',
    marginBottom: 10,
    gap: 10,
  },
  codeInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  cohortBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    width: '100%',
    marginBottom: 14,
  },
  submitCodeBtn: {
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    marginTop: 4,
  },
  submitCodeBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
});
