import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  View,
  Text,
  Switch,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  StatusBar,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChevronRight,
  Save,
  CheckCircle2,
} from 'lucide-react-native';
import { router } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { safeStorage } from '../lib/storage';
import { supabase } from '../lib/supabase';
import { cancelAllScheduledNotifications } from '../lib/notifications';
import { SettingsIcon, SettingsTopBar, SettingsTitle } from '../components/settings/SettingsUI';
import { GlassActionModal, PopoverAnchor, getAnchorFromEvent } from '../components/common/GlassActionModal';
import { ConfirmSheet } from '../components/common/ConfirmSheet';
import { safeJsonParse } from '../lib/safe-json';
import { log } from '../lib/logger';
import { toast } from '../lib/toast';

import { PressableScale } from '../components/common/PressableScale';
type Visibility = 'all' | 'reps' | 'private';

interface PrivacySettingsData {
  visibility: Visibility;
  onlineStatus: boolean;
  readReceipts: boolean;
  allowDms: boolean;
  analytics: boolean;
}

async function fetchPrivacySettings(userId?: string): Promise<Partial<PrivacySettingsData>> {
  const storageKey = `@lecta_privacy_settings_${userId || 'guest'}`;
  let merged: Partial<PrivacySettingsData> = {};

  try {
    const stored = await safeStorage.getItem(storageKey);
    if (stored) {
      merged = safeJsonParse(stored, {});
    }

    if (userId) {
      const { data: profData } = await supabase
        .from('profiles')
        .select('allow_dms, online_status, read_receipts, visibility')
        .eq('id', userId)
        .maybeSingle();

      if (profData) {
        if (profData.allow_dms !== undefined && profData.allow_dms !== null) merged.allowDms = profData.allow_dms;
        if (profData.online_status !== undefined && profData.online_status !== null) merged.onlineStatus = profData.online_status;
        if (profData.read_receipts !== undefined && profData.read_receipts !== null) merged.readReceipts = profData.read_receipts;
        if (profData.visibility) merged.visibility = profData.visibility as Visibility;
      }
    }
  } catch (e) {
    log.error('Error loading privacy settings:', e);
  }

  return merged;
}

export default function PrivacySettingsScreen() {
  const { colors, isDarkMode } = useTheme();
  const { user, logout } = useAuth();
  const queryClient = useQueryClient();

  const [visibility, setVisibility]     = useState<Visibility>('all');
  const [onlineStatus, setOnlineStatus] = useState(true);
  const [readReceipts, setReadReceipts] = useState(true);
  const [allowDms, setAllowDms]         = useState(true);
  const [analytics, setAnalytics]       = useState(false);
  const [isSaving, setIsSaving]         = useState(false);
  const [isDeleting, setIsDeleting]     = useState(false);
  const [confirmDeleteAnchor, setConfirmDeleteAnchor] = useState<PopoverAnchor | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [accountDeletedOpen, setAccountDeletedOpen] = useState(false);
  const [hydrated, setHydrated]         = useState(false);
  const [completionModal, setCompletionModal] = useState<{
    title: string;
    subtitle: string;
    anchor?: PopoverAnchor | null;
  } | null>(null);

  const getStorageKey = () => `@lecta_privacy_settings_${user?.id || 'guest'}`;

  const { data: privacyData } = useQuery({
    queryKey: ['privacySettings', user?.id],
    queryFn: () => fetchPrivacySettings(user?.id),
    staleTime: 1000 * 60 * 5,
  });

  useEffect(() => {
    if (privacyData && !hydrated) {
      if (privacyData.visibility) setVisibility(privacyData.visibility);
      if (privacyData.onlineStatus !== undefined) setOnlineStatus(privacyData.onlineStatus);
      if (privacyData.readReceipts !== undefined) setReadReceipts(privacyData.readReceipts);
      if (privacyData.allowDms !== undefined) setAllowDms(privacyData.allowDms);
      if (privacyData.analytics !== undefined) setAnalytics(privacyData.analytics);
      setHydrated(true);
    }
  }, [privacyData, hydrated]);

  const handleSave = async (anchor?: PopoverAnchor | null) => {
    setIsSaving(true);
    try {
      const payload: PrivacySettingsData = {
        visibility,
        onlineStatus,
        readReceipts,
        allowDms,
        analytics,
      };

      // 1. Save to local storage for instant offline & reload persistence
      await safeStorage.setItem(getStorageKey(), JSON.stringify(payload));

      // 2. Sync to Supabase profiles table if logged in
      if (user?.id) {
        try {
          await supabase
            .from('profiles')
            .update({
              allow_dms: allowDms,
              online_status: onlineStatus,
              read_receipts: readReceipts,
              visibility: visibility,
              updated_at: new Date().toISOString(),
            })
            .eq('id', user.id);

          queryClient.invalidateQueries({ queryKey: ['privacySettings', user.id] });
          queryClient.invalidateQueries({ queryKey: ['profile', user.id] });
        } catch (syncErr) {
          log.warn('Supabase profile sync warning:', syncErr);
        }
      }

      setIsSaving(false);
      setCompletionModal({
        title: 'Privacy Saved',
        subtitle: 'Your privacy preferences have been updated and applied.',
        anchor,
      });
    } catch (err: any) {
      setIsSaving(false);
      toast.fromAlert('Error', 'Could not save privacy preferences. Please try again.');
    }
  };

  const executeDeleteAccount = async () => {
    if (!user) return;
    try {
      setIsDeleting(true);

      let deletedRemotely = false;
      try {
        const { data: edgeData, error: edgeError } = await supabase.functions.invoke('delete-account');
        if (!edgeError && edgeData?.success) {
          deletedRemotely = true;
        }
      } catch (_) {}

      if (!deletedRemotely) {
        await supabase.from('notifications').delete().eq('user_id', user.id);
        await supabase.from('chat_participants').delete().eq('user_id', user.id);
        await supabase.from('feedback').delete().eq('user_id', user.id);
        await supabase.from('profiles').delete().eq('id', user.id);
      }

      await safeStorage.removeItem(`@lecta_privacy_settings_${user.id}`);
      await safeStorage.removeItem(`@lecta_notifications_enabled_${user.id}`);
      await safeStorage.removeItem(`@lecta_read_notifications_${user.id}`);
      await safeStorage.removeItem(`@lecta_deleted_notifications_${user.id}`);
      await safeStorage.removeItem(`@lecta_push_token_${user.id}`);
      await cancelAllScheduledNotifications();

      setIsDeleting(false);
      setConfirmDeleteOpen(false);
      setAccountDeletedOpen(true);
    } catch (err: any) {
      setIsDeleting(false);
      setConfirmDeleteOpen(false);
      toast.fromAlert('Error', err.message || 'Could not delete account. Please try again.');
    }
  };

  const finishAccountDeletion = async () => {
    setAccountDeletedOpen(false);
    await logout();
    queryClient.clear();
    setTimeout(() => {
      router.replace('/login');
    }, 50);
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />

      <SettingsTopBar actionLabel="Save" actionLoading={isSaving} onAction={(e) => handleSave(getAnchorFromEvent(e))} />

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <SettingsTitle title="Privacy & data" subtitle="Control who sees your info and activity" />

        {/* Profile Visibility Section */}
        <Text style={[styles.sectionHeading, { color: colors.text }]}>Profile visibility</Text>
        <View style={[styles.cardGroup]}>
          <PressableScale accessibilityRole="button"
            style={[styles.optionRow, visibility === 'all' && styles.optionRowActive]}
            onPress={() => setVisibility('all')}
            activeOpacity={0.8}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: colors.text }]}>Everyone in Class</Text>
              <Text style={[styles.optionSub, { color: colors.textSecondary }]}>All registered classmates can see your profile details</Text>
            </View>
            {visibility === 'all' && <CheckCircle2 size={18} color={colors.primary} />}
          </PressableScale>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <PressableScale accessibilityRole="button"
            style={[styles.optionRow, visibility === 'reps' && styles.optionRowActive]}
            onPress={() => setVisibility('reps')}
            activeOpacity={0.8}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: colors.text }]}>Course Reps Only</Text>
              <Text style={[styles.optionSub, { color: colors.textSecondary }]}>Only course representatives can view your contact info</Text>
            </View>
            {visibility === 'reps' && <CheckCircle2 size={18} color={colors.primary} />}
          </PressableScale>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          <PressableScale accessibilityRole="button"
            style={[styles.optionRow, visibility === 'private' && styles.optionRowActive]}
            onPress={() => setVisibility('private')}
            activeOpacity={0.8}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: colors.text }]}>Private</Text>
              <Text style={[styles.optionSub, { color: colors.textSecondary }]}>Hide profile from classmates (only visible in chat)</Text>
            </View>
            {visibility === 'private' && <CheckCircle2 size={18} color={colors.primary} />}
          </PressableScale>
        </View>

        {/* Activity & Chat Controls */}
        <Text style={[styles.sectionHeading, { color: colors.text }]}>Chat & online status</Text>
        <View style={[styles.cardGroup]}>
          {/* Online Status */}
          <View style={styles.toggleRow}>
            <SettingsIcon name="eye" color="#5b5bd6" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.toggleTitle, { color: colors.text }]}>Show Online Status</Text>
              <Text style={[styles.toggleSub, { color: colors.textSecondary }]}>Let classmates see when you're active</Text>
            </View>
            <Switch
              value={onlineStatus}
              onValueChange={setOnlineStatus}
              trackColor={{ false: '#d4d4dc', true: colors.blue }}
              thumbColor="#ffffff"
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          {/* Read Receipts */}
          <View style={styles.toggleRow}>
            <SettingsIcon name="read-receipts" color="#3f9f86" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.toggleTitle, { color: colors.text }]}>Read Receipts</Text>
              <Text style={[styles.toggleSub, { color: colors.textSecondary }]}>Show checkmarks when you've read messages</Text>
            </View>
            <Switch
              value={readReceipts}
              onValueChange={setReadReceipts}
              trackColor={{ false: '#d4d4dc', true: colors.blue }}
              thumbColor="#ffffff"
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.divider }]} />

          {/* Allow DMs */}
          <View style={styles.toggleRow}>
            <SettingsIcon name="message" color="#5856D6" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.toggleTitle, { color: colors.text }]}>Allow Direct Messages</Text>
              <Text style={[styles.toggleSub, { color: colors.textSecondary }]}>Allow classmates to start new direct chats</Text>
            </View>
            <Switch
              value={allowDms}
              onValueChange={setAllowDms}
              trackColor={{ false: '#d4d4dc', true: colors.blue }}
              thumbColor="#ffffff"
            />
          </View>
        </View>

        {/* Data & Study Activity */}
        <Text style={[styles.sectionHeading, { color: colors.text }]}>Data & analytics</Text>
        <View style={[styles.cardGroup]}>
          {/* Usage Analytics */}
          <View style={styles.toggleRow}>
            <SettingsIcon name="storage" color="#3f9f86" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.toggleTitle, { color: colors.text }]}>Anonymous App Analytics</Text>
              <Text style={[styles.toggleSub, { color: colors.textSecondary }]}>Help us improve Echo by sharing usage data</Text>
            </View>
            <Switch
              value={analytics}
              onValueChange={setAnalytics}
              trackColor={{ false: '#d4d4dc', true: colors.blue }}
              thumbColor="#ffffff"
            />
          </View>
        </View>

        {/* Save Button */}
        <TouchableOpacity accessibilityRole="button" style={styles.saveBottomBtn} onPress={(e) => handleSave(getAnchorFromEvent(e))} activeOpacity={0.85}>
          <Save size={18} color="#ffffff" />
          <Text style={styles.saveBottomText}>Save Preferences</Text>
        </TouchableOpacity>

        {/* Tucked-away Account Removal */}
        {user && (
          <>
            <Text style={[styles.sectionHeading, { color: colors.text, marginTop: 28 }]}>
              Account data
            </Text>
            <View style={[styles.cardGroup]}>
              <PressableScale accessibilityRole="button"
                style={styles.toggleRow}
                activeOpacity={0.75}
                disabled={isDeleting}
                onPress={(e) => {
                  setConfirmDeleteAnchor(getAnchorFromEvent(e));
                  setConfirmDeleteOpen(true);
                }}
              >
                <SettingsIcon name="delete" color="#e0605a" loading={isDeleting} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.toggleTitle, { color: '#d0544e' }]}>
                    {isDeleting ? 'Deleting Account...' : 'Delete Account'}
                  </Text>
                  <Text style={[styles.toggleSub, { color: colors.textSecondary }]}>
                    Permanently remove your account and all data
                  </Text>
                </View>
                <ChevronRight size={18} color={colors.textSecondary} />
              </PressableScale>
            </View>
          </>
        )}

        <View style={{ height: 32 }} />
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 18, paddingVertical: 20 }}>
          <TouchableOpacity accessibilityRole="link" onPress={() => router.push({ pathname: '/legal', params: { doc: 'privacy' } })}>
            <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '600' }}>Privacy Policy</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="link" onPress={() => router.push({ pathname: '/legal', params: { doc: 'terms' } })}>
            <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '600' }}>Terms of Use</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <ConfirmSheet
        visible={confirmDeleteOpen}
        title="Are you sure?"
        paragraphs={[
          'You will lose your profile, saved materials, bookmarks, study progress and message history.',
          'You will also be removed from your class and every chat you are part of.',
          'This action cannot be undone.',
        ]}
        confirmLabel="Delete account"
        loading={isDeleting}
        onConfirm={executeDeleteAccount}
        onClose={() => setConfirmDeleteOpen(false)}
      />
      <GlassActionModal
        visible={accountDeletedOpen}
        anchor={confirmDeleteAnchor}
        onClose={finishAccountDeletion}
        previewTitle="Account Deleted"
        previewSubtitle="Your account and all associated data have been permanently removed."
        actions={[
          {
            key: 'done',
            label: 'Done',
            icon: <CheckCircle2 size={19} color={colors.success} />,
            onPress: finishAccountDeletion,
          },
        ]}
      />

      <GlassActionModal
        visible={!!completionModal}
        anchor={completionModal?.anchor}
        onClose={() => {
          setCompletionModal(null);
          router.back();
        }}
        previewTitle={completionModal?.title}
        previewSubtitle={completionModal?.subtitle}
        actions={
          completionModal
            ? [
                {
                  key: 'done',
                  label: 'Done',
                  icon: <CheckCircle2 size={19} color={colors.success} />,
                  onPress: () => {
                    setCompletionModal(null);
                    router.back();
                  },
                },
              ]
            : []
        }
      />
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

  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#171717',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  saveBtnText: { fontSize: 13, fontWeight: '700', color: '#ffffff' },

  content: { paddingHorizontal: 24, paddingTop: 4 },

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

  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    gap: 12,
  },
  optionRowActive: {},
  optionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 2 },
  optionSub: { fontSize: 12, lineHeight: 17 },

  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 17,
  },
  toggleTitle: { fontSize: 16.5, marginBottom: 2 },
  toggleSub: { fontSize: 13, lineHeight: 18 },

  saveBottomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#171717',
    borderRadius: 999,
    paddingVertical: 17,
    marginTop: 8,
    shadowColor: '#171717',
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  saveBottomText: { fontSize: 16, fontWeight: '600', color: '#ffffff' },
});
