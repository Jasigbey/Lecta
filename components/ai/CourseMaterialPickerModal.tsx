import React, { useEffect, useMemo, useState } from 'react';
import { resolveFileUrl } from '../../lib/chat-files';
import {
  Alert,
  FlatList,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LogoSpinner } from '../common/LogoSpinner';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import * as LegacyFS from 'expo-file-system/legacy';
import { encode as encodeBase64 } from 'base64-arraybuffer';
import { CheckCircle2, Search, X } from 'lucide-react-native';
import { Books3D as BookOpen } from '../common/Emoji3D';
import { supabase } from '../../lib/supabase';
import { getOfflineFilesMap, OfflineFileRecord } from '../../lib/file-viewer';
import { IosSquircleIcon, SquircleIconName } from '../common/IosSquircleIcon';
import { ChatAttachment } from '../../types/ai';
import { toast } from '../../lib/toast';

import { PressableScale } from '../common/PressableScale';
interface CourseMaterialRow {
  id: string;
  title: string;
  file_url: string;
  file_size: string;
  created_at: string;
  courseCode: string;
  courseTitle: string;
  ext: string;
  mimeType: string;
  isSupportedByAi: boolean;
}

interface CourseMaterialPickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectMaterial: (attachment: ChatAttachment) => void;
  colors: any;
  isDarkMode: boolean;
}

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

function getExtensionFromUrl(url: string): string {
  const clean = (url || '').split('?')[0].split('#')[0];
  const ext = clean.split('.').pop()?.toLowerCase() || 'pdf';
  return ext.length <= 6 ? ext : 'pdf';
}

function isGeminiReadableMime(mime: string): boolean {
  const lower = mime.toLowerCase();
  return (
    lower === 'application/pdf' ||
    lower.startsWith('image/') ||
    lower.startsWith('text/') ||
    lower.startsWith('audio/') ||
    lower.startsWith('video/')
  );
}

function getSquircleForExt(ext: string): SquircleIconName {
  if (ext === 'ppt' || ext === 'pptx') return 'slides';
  if (ext === 'zip') return 'archive';
  return 'doc';
}

async function fetchCourseMaterialsForAi(): Promise<CourseMaterialRow[]> {
  const { data, error } = await supabase
    .from('course_materials')
    .select('id, title, file_url, file_size, created_at, courses(code, title)')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) throw error;

  return (data || [])
    .filter((m: any) => !!m.file_url)
    .map((m: any) => {
      const ext = getExtensionFromUrl(m.file_url);
      const mimeType = MIME_BY_EXT[ext] || 'application/pdf';
      return {
        id: m.id,
        title: m.title || 'Untitled Material',
        file_url: m.file_url,
        file_size: m.file_size || '',
        created_at: m.created_at,
        courseCode: m.courses?.code || 'GENERAL',
        courseTitle: m.courses?.title || '',
        ext,
        mimeType,
        isSupportedByAi: isGeminiReadableMime(mimeType),
      };
    });
}

/**
 * Modal picker allowing students to attach uploaded Course Materials directly to Echo AI.
 */
export function CourseMaterialPickerModal({
  visible,
  onClose,
  onSelectMaterial,
  colors,
  isDarkMode,
}: CourseMaterialPickerModalProps) {
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const [selectedCourse, setSelectedCourse] = useState<string>('ALL');
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [offlineMap, setOfflineMap] = useState<Record<string, OfflineFileRecord>>({});

  const { data: materials = [], isLoading, refetch } = useQuery({
    queryKey: ['aiCourseMaterials'],
    queryFn: fetchCourseMaterialsForAi,
    enabled: visible,
    staleTime: 1000 * 60 * 3,
  });

  useEffect(() => {
    if (!visible) {
      setSearch('');
      setSelectedCourse('ALL');
      setSelectingId(null);
      return;
    }
    getOfflineFilesMap().then(setOfflineMap);
  }, [visible]);

  const courseCodes = useMemo(() => {
    const set = new Set<string>();
    materials.forEach((m) => set.add(m.courseCode));
    return ['ALL', ...Array.from(set)];
  }, [materials]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((item) => {
      const matchesCourse = selectedCourse === 'ALL' || item.courseCode === selectedCourse;
      const matchesQuery =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.courseCode.toLowerCase().includes(q) ||
        item.courseTitle.toLowerCase().includes(q);
      return matchesCourse && matchesQuery;
    });
  }, [materials, selectedCourse, search]);

  const handlePickItem = async (item: CourseMaterialRow) => {
    if (selectingId) return;

    if (!item.isSupportedByAi) {
      toast.fromAlert('Format Not Directly Readable', `Echo AI can currently read PDF, image, and text files directly. "${item.title}" is a .${item.ext.toUpperCase()} file.`);
      return;
    }

    setSelectingId(item.id);
    try {
      let localUri = '';
      let base64Data = '';

      if (Platform.OS === 'web') {
        const res = await fetch(item.file_url);
        if (!res.ok) throw new Error('Could not download material');
        const buf = await res.arrayBuffer();
        base64Data = encodeBase64(buf);
        localUri = item.file_url;
      } else {
        const offlineRecord = offlineMap[item.id];
        if (offlineRecord?.localUri) {
          const info = await LegacyFS.getInfoAsync(offlineRecord.localUri);
          if (info.exists) {
            localUri = offlineRecord.localUri;
          }
        }

        if (!localUri) {
          const destUri = `${LegacyFS.cacheDirectory}ai_course_${item.id}.${item.ext}`;
          const existing = await LegacyFS.getInfoAsync(destUri);
          if (existing.exists) {
            localUri = destUri;
          } else {
            const downloadRes = await LegacyFS.downloadAsync(await resolveFileUrl(item.file_url), destUri);
            if (downloadRes.status < 200 || downloadRes.status >= 300) {
              throw new Error(`Download failed (HTTP ${downloadRes.status})`);
            }
            localUri = downloadRes.uri;
          }
        }

        base64Data = await LegacyFS.readAsStringAsync(localUri, {
          encoding: LegacyFS.EncodingType.Base64,
        });
      }

      if (!base64Data) {
        throw new Error('Could not read file contents.');
      }

      const displayName = item.title.toLowerCase().endsWith(`.${item.ext}`)
        ? item.title
        : `${item.title}.${item.ext}`;

      onSelectMaterial({
        uri: localUri,
        name: displayName,
        mimeType: item.mimeType,
        type: item.mimeType.startsWith('image/') ? 'image' : 'document',
        base64Data,
      });
      onClose();
    } catch (err: any) {
      toast.fromAlert('Attachment Error', err?.message || 'Failed to load course material for AI.');
    } finally {
      setSelectingId(null);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.root,
          {
            backgroundColor: colors.background,
            paddingTop: Platform.OS === 'ios' ? 14 : Math.max(insets.top, 12),
            paddingBottom: Math.max(insets.bottom, 16),
          },
        ]}
      >
        <View style={[styles.header, { borderBottomColor: colors.cardBorder }]}>
          <View style={styles.headerLeft}>
            <View
              style={[
                styles.headerIcon,
                { backgroundColor: isDarkMode ? 'rgba(115, 115, 115, 0.2)' : '#f4f4f5' },
              ]}
            >
              <BookOpen size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.headerTitle, { color: colors.text }]}>Course Materials</Text>
              <Text style={[styles.headerSub, { color: colors.textSecondary }]}>
                Select a PDF, image, or text file for Echo AI to read
              </Text>
            </View>
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close"
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
            activeOpacity={0.7}
          >
            <X size={18} color={colors.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.controls}>
          <View
            style={[
              styles.searchWrap,
              { backgroundColor: colors.inputBg, borderColor: colors.inputBorder },
            ]}
          >
            <Search size={16} color={colors.textMuted} />
            <TextInput
              style={[styles.searchInput, { color: colors.text }]}
              placeholder="Search materials or course code..."
              placeholderTextColor={colors.textMuted}
              value={search}
              onChangeText={setSearch}
            />
            {search.length > 0 && (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={() => setSearch('')}>
                <X size={15} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          {courseCodes.length > 2 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {courseCodes.map((code) => {
                const active = selectedCourse === code;
                return (
                  <TouchableOpacity accessibilityRole="button"
                    key={code}
                    onPress={() => setSelectedCourse(code)}
                    activeOpacity={0.75}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primary : colors.card,
                        borderColor: active ? colors.primary : colors.cardBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? '#ffffff' : colors.textSecondary },
                      ]}
                    >
                      {code === 'ALL' ? 'All Courses' : code}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
        </View>

        {isLoading ? (
          <View style={styles.centerState}>
            <LogoSpinner size="large" color={colors.primary} />
            <Text style={[styles.stateText, { color: colors.textSecondary }]}>
              Loading course materials...
            </Text>
          </View>
        ) : filtered.length === 0 ? (
          <View style={styles.centerState}>
            <Text style={[styles.stateTitle, { color: colors.text }]}>No matching materials</Text>
            <Text style={[styles.stateText, { color: colors.textSecondary }]}>
              {materials.length === 0
                ? 'Your class has no uploaded materials yet.'
                : 'Try clearing your search or course filter.'}
            </Text>
            <TouchableOpacity accessibilityRole="button"
              onPress={() => refetch()}
              style={[styles.retryBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.retryBtnText, { color: colors.onPrimary }]}>Refresh</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => {
              const isBusy = selectingId === item.id;
              const isOffline = !!offlineMap[item.id]?.localUri;

              return (
                <PressableScale accessibilityRole="button"
                  style={[
                    styles.itemCard,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.cardBorder,
                      opacity: item.isSupportedByAi ? 1 : 0.65,
                    },
                  ]}
                  activeOpacity={0.75}
                  disabled={!!selectingId}
                  onPress={() => handlePickItem(item)}
                >
                  <IosSquircleIcon
                    name={getSquircleForExt(item.ext)}
                    size={42}
                    color={item.isSupportedByAi ? colors.primary : colors.textMuted}
                    iconColor="#ffffff"
                  />

                  <View style={styles.itemBody}>
                    <View style={styles.itemMetaRow}>
                      <View
                        style={[
                          styles.courseBadge,
                          {
                            backgroundColor: isDarkMode ? 'rgba(115, 115, 115, 0.2)' : '#f4f4f5',
                          },
                        ]}
                      >
                        <Text style={[styles.courseBadgeText, { color: colors.primary }]}>
                          {item.courseCode}
                        </Text>
                      </View>
                      <Text style={[styles.extText, { color: colors.textMuted }]}>
                        {item.ext.toUpperCase()}
                        {item.file_size ? ` · ${item.file_size}` : ''}
                      </Text>
                      {isOffline && (
                        <View style={styles.offlineTag}>
                          <CheckCircle2 size={11} color="#3f9f86" />
                          <Text style={styles.offlineTagText}>Offline</Text>
                        </View>
                      )}
                    </View>

                    <Text style={[styles.itemTitle, { color: colors.text }]} numberOfLines={1}>
                      {item.title}
                    </Text>
                  </View>

                  {isBusy ? (
                    <LogoSpinner size="small" color={colors.primary} />
                  ) : null}
                </PressableScale>
              );
            }}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    gap: 12,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  headerSub: {
    fontSize: 12,
    marginTop: 1,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controls: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
    gap: 10,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    padding: 0,
  },
  chipsRow: {
    gap: 8,
    paddingBottom: 4,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  listContent: {
    padding: 16,
    gap: 10,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 24,
    borderWidth: 1,
    gap: 12,
  },
  itemBody: {
    flex: 1,
    gap: 4,
  },
  itemMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  courseBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  courseBadgeText: {
    fontSize: 10,
    fontWeight: '600',
  },
  extText: {
    fontSize: 11,
    fontWeight: '600',
  },
  offlineTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  offlineTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#3f9f86',
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 10,
  },
  stateTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  stateText: {
    fontSize: 13,
    textAlign: 'center',
  },
  retryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    marginTop: 4,
  },
  retryBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
});
