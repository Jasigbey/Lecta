import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  StyleSheet,
  StatusBar,
  Switch,
  Alert,
  Image,
} from 'react-native';
import { LogoSpinner } from '../components/common/LogoSpinner';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft,
  Users,
  Search,
  Check,
  Shield,
  Pin,
  Sparkles,
  Camera,
} from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useCourses } from '../lib/courses-data';
import { supabase } from '../lib/supabase';
import { searchContacts } from '../lib/contacts';
import { DefaultPersonAvatar } from '../components/common/DefaultPersonAvatar';
import { HeaderButton } from '../components/common/HeaderButton';
import { toast } from '../lib/toast';

import { PressableScale } from '../components/common/PressableScale';
const colorOptions = [
  { bg: '#f4f4f5', text: '#0a0a0a', name: 'Black' },
  { bg: '#e5e5e5', text: '#262626', name: 'Charcoal' },
  { bg: '#d4d4d4', text: '#404040', name: 'Graphite' },
  { bg: '#f4f4f5', text: '#525252', name: 'Slate' },
  { bg: '#e5e5e5', text: '#737373', name: 'Grey' },
  { bg: '#f6f6f8', text: '#171717', name: 'Ink' },
];

export default function CreateGroupScreen() {
  const { colors, isDarkMode } = useTheme();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: dbCourses = [] } = useCourses();
  const courseTags = ['General', ...dbCourses.map((c) => c.code), 'Project'];
  const [groupName, setGroupName] = useState('');
  const [selectedTag, setSelectedTag] = useState('General');
  const [selectedColor, setSelectedColor] = useState(colorOptions[0]);
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [memberQuery, setMemberQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [broadcastOnly, setBroadcastOnly] = useState(false);
  const [pinGroup, setPinGroup] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(memberQuery), 250);
    return () => clearTimeout(timer);
  }, [memberQuery]);

  const { data: filteredContacts = [], isLoading: loadingContacts } = useQuery({
    queryKey: ['groupContacts', user?.id, debouncedQuery],
    queryFn: () =>
      searchContacts({
        currentUserId: user!.id,
        query: debouncedQuery,
        limit: 40,
      }),
    enabled: !!user?.id,
    staleTime: 1000 * 60 * 2,
  });

  const toggleMember = (id: string) => {
    setSelectedMembers((prev) =>
      prev.includes(id) ? prev.filter((mId) => mId !== id) : [...prev, id]
    );
  };

  const handleCreate = async () => {
    if (!groupName.trim()) {
      toast.fromAlert('Group Name Required', 'Please enter a name for your group chat.');
      return;
    }
    if (!user?.id || creating) return;

    setCreating(true);
    try {
      const { data: convData, error: convError } = await supabase
        .from('chat_conversations')
        .insert({
          title: groupName.trim(),
          is_group: true,
          category: selectedTag,
          color_bg: selectedColor.bg,
          color_text: selectedColor.text,
          created_by: user.id,
        })
        .select()
        .single();

      if (convError || !convData) throw convError;

      const participants = [
        { conversation_id: convData.id, user_id: user.id, role: 'admin', is_pinned: pinGroup },
        ...selectedMembers.map((memberId) => ({
          conversation_id: convData.id,
          user_id: memberId,
          role: 'member',
        })),
      ];

      const { error: partError } = await supabase
        .from('chat_participants')
        .insert(participants);

      if (partError) throw partError;

      queryClient.invalidateQueries({ queryKey: ['chats', user.id] });
      router.replace(`/chat-detail?id=${convData.id}`);
    } catch (err: any) {
      toast.fromAlert('Error', err?.message || 'Could not create group chat. Please try again.');
    } finally {
      setCreating(false);
    }
  };

  const getInitials = (name: string) => {
    const parts = name.trim().split(' ');
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.substring(0, 2).toUpperCase();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />

      {/* Header Bar */}
      <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.cardBorder }]}>
        <HeaderButton accessibilityLabel="Go back"
          style={[styles.iconBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <ChevronLeft size={22} color={colors.text} />
        </HeaderButton>

        <Text style={[styles.headerTitle, { color: colors.text }]}>New Group Chat</Text>

        <TouchableOpacity accessibilityRole="button"
          style={[
            styles.createBtn,
            { backgroundColor: groupName.trim() ? '#171717' : colors.cardBorder },
          ]}
          onPress={handleCreate}
          disabled={!groupName.trim() || creating}
          activeOpacity={0.8}
        >
          {creating ? (
            <LogoSpinner size="small" color="#ffffff" />
          ) : (
            <Text style={[styles.createBtnText, { color: groupName.trim() ? '#ffffff' : colors.textMuted }]}>
              Create
            </Text>
          )}
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          {/* Avatar & Group Name Card */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <View style={styles.avatarRow}>
              <View style={[styles.groupAvatar, { backgroundColor: selectedColor.bg }]}>
                <Users size={26} color={selectedColor.text} />
                <View style={styles.cameraBadge}>
                  <Camera size={12} color="#ffffff" />
                </View>
              </View>

              <View style={styles.nameInputWrap}>
                <TextInput
                  style={[styles.nameInput, { color: colors.text }]}
                  placeholder="Group Name (e.g. CSM 483 Study Group)"
                  placeholderTextColor={colors.textMuted}
                  value={groupName}
                  onChangeText={setGroupName}
                  maxLength={40}
                />
                <Text style={[styles.charCount, { color: colors.textMuted }]}>
                  {groupName.length}/40
                </Text>
              </View>
            </View>

            {/* Color Selector */}
            <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Theme Color</Text>
            <View style={styles.colorRow}>
              {colorOptions.map((c, i) => (
                <TouchableOpacity accessibilityRole="button"
                  key={i}
                  onPress={() => setSelectedColor(c)}
                  style={[
                    styles.colorDot,
                    { backgroundColor: c.bg, borderColor: c.text },
                    selectedColor.name === c.name && styles.colorDotSelected,
                  ]}
                  activeOpacity={0.8}
                >
                  {selectedColor.name === c.name && <Check size={14} color={c.text} />}
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Subject / Course Tag Selector */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Course / Tag</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tagRow}>
              {courseTags.map((tag) => {
                const active = selectedTag === tag;
                return (
                  <TouchableOpacity accessibilityRole="button"
                    key={tag}
                    onPress={() => setSelectedTag(tag)}
                    style={[
                      styles.tagPill,
                      {
                        backgroundColor: active ? '#171717' : colors.inputBg,
                        borderColor: active ? '#171717' : colors.cardBorder,
                      },
                    ]}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.tagText, { color: active ? '#ffffff' : colors.textSecondary }]}>
                      {tag}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Group Options Card */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Group Settings</Text>

            <View style={styles.optionRow}>
              <View style={styles.optionLeft}>
                <Shield size={18} color={colors.primary} style={{ marginRight: 10 }} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.optionTitle, { color: colors.text }]}>Announcements Only</Text>
                  <Text style={[styles.optionSub, { color: colors.textSecondary }]}>
                    Only Course Reps & Admins can send messages
                  </Text>
                </View>
              </View>
              <Switch
                value={broadcastOnly}
                onValueChange={setBroadcastOnly}
                trackColor={{ false: colors.cardBorder, true: colors.blue }}
                thumbColor="#ffffff"
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.cardBorder }]} />

            <View style={styles.optionRow}>
              <View style={styles.optionLeft}>
                <Pin size={18} color={colors.primary} style={{ marginRight: 10 }} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.optionTitle, { color: colors.text }]}>Pin Group to Top</Text>
                  <Text style={[styles.optionSub, { color: colors.textSecondary }]}>
                    Keep this group chat pinned at top of list
                  </Text>
                </View>
              </View>
              <Switch
                value={pinGroup}
                onValueChange={setPinGroup}
                trackColor={{ false: colors.cardBorder, true: colors.blue }}
                thumbColor="#ffffff"
              />
            </View>
          </View>

          {/* Member Selection Section */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <View style={styles.memberHeader}>
              <Text style={[styles.sectionTitle, { color: colors.textSecondary, marginBottom: 0 }]}>
                Add Members ({selectedMembers.length})
              </Text>
            </View>

            {/* Member Search Bar */}
            <View style={[styles.searchBar, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder }]}>
              <Search size={16} color={colors.textMuted} />
              <TextInput
                style={[styles.searchInput, { color: colors.text }]}
                placeholder="Search classmates by name or department..."
                placeholderTextColor={colors.textMuted}
                value={memberQuery}
                onChangeText={setMemberQuery}
              />
            </View>

            {/* Contacts List */}
            {loadingContacts ? (
              <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                <LogoSpinner size="small" color={colors.primary} />
              </View>
            ) : filteredContacts.length === 0 ? (
              <Text style={{ fontSize: 13, color: colors.textSecondary, textAlign: 'center', paddingVertical: 14 }}>
                No classmates found.
              </Text>
            ) : (
              filteredContacts.map((contact, idx) => {
                const isSelected = selectedMembers.includes(contact.id);
                return (
                  <PressableScale accessibilityRole="button"
                    key={contact.id ? `${contact.id}-${idx}` : `contact-${idx}`}
                    style={[styles.contactRow, { borderBottomColor: colors.cardBorder }]}
                    onPress={() => toggleMember(contact.id)}
                    activeOpacity={0.7}
                  >
                    <View style={{ marginRight: 12 }}>
                      {contact.avatar_url ? (
                        <Image
                          source={{ uri: contact.avatar_url }}
                          style={{ width: 42, height: 42, borderRadius: 21 }}
                        />
                      ) : (
                        <DefaultPersonAvatar size={42} isDarkMode={isDarkMode} />
                      )}
                    </View>

                    <View style={styles.contactInfo}>
                      <Text style={[styles.contactName, { color: colors.text }]}>{contact.name}</Text>
                      <Text style={[styles.contactSub, { color: colors.textSecondary }]}>
                        {contact.dept} • {contact.role}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.checkbox,
                        {
                          backgroundColor: isSelected ? '#171717' : 'transparent',
                          borderColor: isSelected ? '#171717' : colors.cardBorder,
                        },
                      ]}
                    >
                      {isSelected && <Check size={14} color="#ffffff" strokeWidth={3} />}
                    </View>
                  </PressableScale>
                );
              })
            )}
          </View>

          <View style={{ height: 40 }} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  createBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
  createBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  scrollView: {
    flex: 1,
  },
  content: {
    padding: 16,
    gap: 16,
  },
  card: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
  },
  groupAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  groupAvatarText: {
    fontSize: 22,
    fontWeight: '600',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: '#171717',
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  nameInputWrap: {
    flex: 1,
  },
  nameInput: {
    fontSize: 16,
    fontWeight: '700',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#171717',
  },
  charCount: {
    fontSize: 11,
    textAlign: 'right',
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  colorRow: {
    flexDirection: 'row',
    gap: 12,
  },
  colorDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  colorDotSelected: {
    transform: [{ scale: 1.1 }],
  },
  tagRow: {
    gap: 8,
  },
  tagPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  tagText: {
    fontSize: 13,
    fontWeight: '700',
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingRight: 10,
  },
  optionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  optionSub: {
    fontSize: 12,
    marginTop: 2,
  },
  divider: {
    height: 1,
    marginVertical: 8,
  },
  memberHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    gap: 8,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    padding: 0,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  contactAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  contactAvatarText: {
    fontSize: 15,
    fontWeight: '600',
  },
  contactInfo: {
    flex: 1,
  },
  contactName: {
    fontSize: 15,
    fontWeight: '700',
  },
  contactSub: {
    fontSize: 12,
    marginTop: 2,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
