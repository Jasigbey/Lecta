import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  StyleSheet,
  StatusBar,
  Alert,
  Image,
} from 'react-native';
import { LogoSpinner } from '../components/common/LogoSpinner';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  ChevronLeft,
  Search,
  Users,
  MessageSquare,
  Bot,
  BadgeCheck,
  Megaphone,
  ChevronRight,
  UserCheck,
} from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { safeStorage } from '../lib/storage';
import { searchContacts, ContactItem } from '../lib/contacts';
import { DefaultPersonAvatar } from '../components/common/DefaultPersonAvatar';
import { HeaderButton } from '../components/common/HeaderButton';
import { safeJsonParse } from '../lib/safe-json';
import { log } from '../lib/logger';
import { toast } from '../lib/toast';

import { PressableScale } from '../components/common/PressableScale';
const categoryTabs = ['All', 'Student', 'Rep', 'Lecturer'];

export default function NewChatScreen() {
  const { colors, isDarkMode } = useTheme();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeTab, setActiveTab] = useState('All');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery), 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const { data: filteredContacts = [], isLoading: loading } = useQuery({
    queryKey: ['contacts', user?.id, debouncedQuery, activeTab],
    queryFn: () =>
      searchContacts({
        currentUserId: user!.id,
        query: debouncedQuery,
        roleFilter: activeTab,
        limit: 40,
      }),
    enabled: !!user?.id,
    staleTime: 1000 * 60 * 2,
  });

  const startChat = async (contact: ContactItem) => {
    if (!user) return;

    // Check if user disabled direct messages in privacy settings
    try {
      const myPrivacyStr = await safeStorage.getItem(`@lecta_privacy_settings_${user.id}`);
      if (myPrivacyStr) {
        const myPrivacy = safeJsonParse<any>(myPrivacyStr, {});
        if (myPrivacy.allowDms === false && (contact as any).rawRole !== 'rep' && (contact as any).rawRole !== 'lecturer') {
          Alert.alert(
            'Direct Messaging Disabled',
            'You have disabled direct messages in Privacy Settings. Enable "Allow Direct Messages" in Settings → Privacy to message classmates.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Privacy Settings', onPress: () => router.push('/privacy-settings') },
            ]
          );
          return;
        }
      }
    } catch (privErr) {
      log.warn('Privacy check warning:', privErr);
    }

    setCreating(true);

    try {
      // Create a direct message conversation
      const { data: convData, error: convError } = await supabase
        .from('chat_conversations')
        .insert({
          title: contact.name,
          is_group: false,
          category: 'Direct',
          created_by: user.id,
        })
        .select()
        .single();

      if (convError || !convData) throw convError;

      const conversationId = convData.id;

      // Add both participants
      const { error: partError } = await supabase
        .from('chat_participants')
        .insert([
          { conversation_id: conversationId, user_id: user.id, role: 'admin' },
          { conversation_id: conversationId, user_id: contact.id, role: 'member' },
        ]);

      if (partError) throw partError;

      queryClient.invalidateQueries({ queryKey: ['chats', user.id] });
      router.replace(`/chat-detail?id=${conversationId}`);
    } catch (err: any) {
      log.error('Error creating chat:', err);
      toast.fromAlert('Error', `Could not create conversation: ${err?.message || JSON.stringify(err)}`);
      setCreating(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.cardBorder }]}>
        <HeaderButton accessibilityLabel="Go back"
          style={[styles.backBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
          onPress={() => router.back()}
          activeOpacity={0.7}
          disabled={creating}
        >
          <ChevronLeft size={22} color={colors.text} />
        </HeaderButton>
        <Text style={[styles.headerTitle, { color: colors.text }]}>New Chat</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Search Input */}
      <View style={[styles.searchRow, { backgroundColor: colors.background }]}>
        <View style={[styles.searchBox, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]}>
          <Search size={18} color={colors.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder="Search name, ID, or department..."
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoFocus
          />
        </View>
      </View>

      {/* Horizontal Filter Tabs */}
      <View style={[styles.filterScroll, { backgroundColor: colors.background, borderBottomColor: colors.cardBorder }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScrollContent}>
          {categoryTabs.map((tab) => {
            const isSelected = activeTab === tab;
            return (
              <TouchableOpacity accessibilityRole="button"
                key={tab}
                onPress={() => setActiveTab(tab)}
                style={[
                  styles.filterPill,
                  { backgroundColor: isSelected ? colors.primary : colors.card },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.filterPillText, { color: isSelected ? colors.onPrimary : colors.textSecondary }]}>
                  {tab}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Main List */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {creating && (
          <View style={{ padding: 20, alignItems: 'center' }}>
            <LogoSpinner size="small" color={colors.primary} />
            <Text style={{ marginTop: 8, color: colors.textSecondary }}>Starting conversation...</Text>
          </View>
        )}

        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Contacts on Echo</Text>
        
        {filteredContacts.length === 0 ? (
          <View style={{ padding: 20, alignItems: 'center' }}>
            <Text style={{ color: colors.textSecondary }}>No users found.</Text>
          </View>
        ) : (
          <View style={[styles.contactCardContainer, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            {filteredContacts.map((contact: any, index: number) => {
              const isLast = index === filteredContacts.length - 1;
              return (
                <PressableScale accessibilityRole="button"
                  key={contact.id ? `${contact.id}-${index}` : `contact-${index}`}
                  style={[
                    styles.contactRow,
                    !isLast && { borderBottomWidth: 1, borderBottomColor: colors.cardBorder },
                  ]}
                  onPress={() => startChat(contact)}
                  activeOpacity={0.7}
                  disabled={creating}
                >
                  {contact.avatar_url ? (
                    <Image source={{ uri: contact.avatar_url }} style={styles.avatarImage} />
                  ) : (
                    <DefaultPersonAvatar size={44} isDarkMode={isDarkMode} />
                  )}

                  <View style={styles.contactContent}>
                    <View style={styles.nameRow}>
                      <Text style={[styles.contactName, { color: colors.text }]} numberOfLines={1}>
                        {contact.name}
                      </Text>
                      {contact.isVerified && <BadgeCheck size={14} color={colors.primary} style={{ marginLeft: 4 }} />}
                    </View>
                    <Text style={[styles.contactRole, { color: colors.textSecondary }]} numberOfLines={1}>
                      {contact.role} • {contact.dept}
                    </Text>
                    <Text style={[styles.contactId, { color: colors.textMuted }]}>{contact.idNum}</Text>
                  </View>

                  <ChevronRight size={18} color={colors.textMuted} />
                </PressableScale>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: '600' },

  searchRow: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, fontWeight: '500', padding: 0 },

  filterScroll: { borderBottomWidth: 1 },
  filterScrollContent: { paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
  filterPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
  filterPillText: { fontSize: 13, fontWeight: '600' },

  scrollView: { flex: 1 },
  scrollContent: { paddingBottom: 30 },

  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
    paddingHorizontal: 20,
    marginTop: 8,
    marginBottom: 8,
  },

  contactCardContainer: {
    marginHorizontal: 16,
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  avatarText: { fontSize: 16, fontWeight: '700' },
  contactContent: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center' },
  contactName: { fontSize: 15, fontWeight: '700' },
  contactRole: { fontSize: 13, marginTop: 2 },
  contactId: { fontSize: 11, marginTop: 1 },
});
