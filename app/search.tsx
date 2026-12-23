import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  SectionList,
  Pressable,
  StatusBar,
  StyleSheet,
  Keyboard,
} from 'react-native';
import { LogoSpinner } from '../components/common/LogoSpinner';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, Search, MessageCircle, Megaphone, FileText } from 'lucide-react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { log } from '../lib/logger';
import { openInAppFile } from '../lib/file-viewer';
import type { ChatItemData } from '../lib/chat-data';
import { HeaderButton } from '../components/common/HeaderButton';

type Hit =
  | { kind: 'chat'; id: string; title: string; subtitle: string }
  | { kind: 'announcement'; id: string; title: string; subtitle: string }
  | { kind: 'document'; id: string; title: string; subtitle: string; url: string };

interface Section {
  title: string;
  data: Hit[];
}

/** Characters that would break a PostgREST .or() filter or act as wildcards. */
const cleanTerm = (q: string) => q.replace(/[%*,()\\]/g, ' ').trim();

export default function SearchScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [loading, setLoading] = useState(false);
  const [remote, setRemote] = useState<{ announcements: Hit[]; documents: Hit[] }>({
    announcements: [],
    documents: [],
  });

  useEffect(() => {
    const t = setTimeout(() => setDebounced(cleanTerm(query)), 300);
    return () => clearTimeout(t);
  }, [query]);

  // Chats come from the already loaded list (no extra request).
  const chatHits = useMemo<Hit[]>(() => {
    if (debounced.length < 2 || !user?.id) return [];
    const q = debounced.toLowerCase();
    const chats = queryClient.getQueryData<ChatItemData[]>(['chats', user.id]) ?? [];
    return chats
      .filter((c) => c.name.toLowerCase().includes(q) || (c.subtitle || '').toLowerCase().includes(q))
      .slice(0, 8)
      .map((c) => ({ kind: 'chat' as const, id: c.id, title: c.name, subtitle: c.subtitle }));
  }, [debounced, user?.id, queryClient]);

  useEffect(() => {
    if (debounced.length < 2) {
      setRemote({ announcements: [], documents: [] });
      return;
    }
    let alive = true;
    setLoading(true);
    (async () => {
      try {
        const like = `%${debounced}%`;
        const [ann, docs] = await Promise.all([
          supabase
            .from('announcements')
            .select('id, title, body')
            .or(`title.ilike.${like},body.ilike.${like}`)
            .order('created_at', { ascending: false })
            .limit(8),
          supabase
            .from('course_materials')
            .select('id, title, file_url, courses(code)')
            .ilike('title', like)
            .order('created_at', { ascending: false })
            .limit(8),
        ]);
        if (!alive) return;
        setRemote({
          announcements: (ann.data ?? []).map((a: any) => ({
            kind: 'announcement' as const,
            id: a.id,
            title: a.title,
            subtitle: String(a.body || '').slice(0, 90),
          })),
          documents: (docs.data ?? []).map((d: any) => {
            const course = Array.isArray(d.courses) ? d.courses[0] : d.courses;
            return {
              kind: 'document' as const,
              id: d.id,
              title: d.title,
              subtitle: course?.code || 'Course material',
              url: d.file_url,
            };
          }),
        });
      } catch (e) {
        log.warn('Search failed', e);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [debounced]);

  const sections: Section[] = [
    { title: 'Chats', data: chatHits },
    { title: 'Announcements', data: remote.announcements },
    { title: 'Course materials', data: remote.documents },
  ].filter((s) => s.data.length > 0);

  const open = (hit: Hit) => {
    Keyboard.dismiss();
    if (hit.kind === 'chat') router.push({ pathname: '/chat-detail', params: { id: hit.id } });
    else if (hit.kind === 'announcement') router.push('/announcements');
    else if (hit.url) openInAppFile(hit.url, hit.title, undefined, hit.id);
  };

  const Icon = (k: Hit['kind']) => (k === 'chat' ? MessageCircle : k === 'announcement' ? Megaphone : FileText);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />
      <View style={styles.header}>
        <HeaderButton
          accessibilityLabel="Go back"
          style={[styles.back, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
          onPress={() => router.back()}
        >
          <ChevronLeft size={22} color={colors.text} />
        </HeaderButton>
        <View style={[styles.field, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]}>
          <Search size={17} color={colors.textMuted} />
          <TextInput
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder="Search chats, announcements, materials"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.text }]}
            returnKeyType="search"
            autoCorrect={false}
            accessibilityLabel="Search"
          />
          {loading ? <LogoSpinner size="small" color={colors.primary} /> : null}
        </View>
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(h) => `${h.kind}-${h.id}`}
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        renderSectionHeader={({ section }) => (
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{section.title}</Text>
        )}
        renderItem={({ item }) => {
          const I = Icon(item.kind);
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.title}. ${item.subtitle}`}
              onPress={() => open(item)}
              style={[styles.row, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
            >
              <I size={18} color={colors.primary} />
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>
                  {item.title}
                </Text>
                {item.subtitle ? (
                  <Text style={[styles.rowSub, { color: colors.textSecondary }]} numberOfLines={1}>
                    {item.subtitle}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: colors.textMuted }]}>
            {debounced.length < 2 ? 'Type at least 2 letters to search.' : loading ? '' : 'No results found.'}
          </Text>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  back: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
  },
  input: { flex: 1, fontSize: 15, paddingVertical: 0 },
  list: { paddingHorizontal: 16, paddingBottom: 40 },
  sectionTitle: { fontSize: 12, fontWeight: '700', marginTop: 16, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: 1, marginBottom: 8 },
  rowText: { flex: 1 },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  rowSub: { fontSize: 12.5, marginTop: 2 },
  empty: { textAlign: 'center', marginTop: 48, fontSize: 14 },
});
