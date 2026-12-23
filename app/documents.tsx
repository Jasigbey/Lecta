import React, { useState, useCallback, useEffect } from 'react';
import { useLogoRefresh } from '../components/common/LogoRefresh';
import { SwipeToDelete } from '../components/common/SwipeToDelete';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  StatusBar,
  RefreshControl,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  Search,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
  CheckCircle2,
  HardDrive,
  X,
  GraduationCap,
  KeyRound,
} from 'lucide-react-native';
import { ClassAccessModal } from '../components/common/ClassAccessModal';
import { router } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import {
  previewDocumentInApp,
  downloadFileOffline,
  deleteOfflineFile,
  clearAllOfflineVault,
  getOfflineFilesMap,
  getOfflineStorageStats,
  OfflineFileRecord,
} from '../lib/file-viewer';
import { getDynamicCourseColor } from '../lib/courses-data';
import {
  DocumentDetailsModal,
  DocumentModalData,
} from '../components/documents/DocumentDetailsModal';
import { DocumentsSkeleton } from '../components/common/Skeleton';
import { IosSquircleIcon, SquircleIconName } from '../components/common/IosSquircleIcon';
import { CircularDownloadProgress } from '../components/common/CircularDownloadProgress';
import { GlassActionModal, PopoverAnchor, getAnchorFromEvent } from '../components/common/GlassActionModal';
import { HeaderButton } from '../components/common/HeaderButton';
import { toast } from '../lib/toast';
import { styles } from '../styles/documents.styles';

import { PressableScale } from '../components/common/PressableScale';
interface Document {
  id: string;
  name: string;
  size: string;
  date: string;
  author: string;
  type: string;
  file_url: string;
}

interface CourseGroup {
  id: string;
  code: string;
  title: string;
  instructor: string;
  color: string;
  bgColor: string;
  documents: Document[];
}

const formatDate = (dateStr: string): string => {
  const date = new Date(dateStr);
  const now = new Date();
  const diff = Math.floor((now.getTime() - date.getTime()) / (1000 * 60));
  if (diff < 60) return `${diff} mins ago`;
  if (diff < 1440) return `${Math.floor(diff / 60)} hours ago`;
  const days = Math.floor(diff / 1440);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

const getFileType = (url: string): string => {
  if (!url) return 'pdf';
  const ext = url.split('.').pop()?.toLowerCase() || 'pdf';
  if (['pptx', 'ppt'].includes(ext)) return 'pptx';
  if (['docx', 'doc'].includes(ext)) return 'docx';
  if (ext === 'zip') return 'zip';
  return 'pdf';
};

function getFileSquircleName(type: string): SquircleIconName {
  if (type === 'pptx') return 'slides';
  if (type === 'zip') return 'archive';
  return 'doc';
}

// ─── Query function (outside component) ────────────────────────────────────

async function fetchMaterialsData(): Promise<{ groups: CourseGroup[]; expanded: Record<string, boolean> }> {
  const { data, error } = await supabase
    .from('course_materials')
    .select('*, courses(id, code, title, instructor, accent_color, bg_color), profiles(full_name)')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) throw error;

  const grouped: Record<string, CourseGroup> = {};
  (data || []).forEach((m: any) => {
    const courseCode = m.courses?.code || 'GENERAL';
    const courseColors = getDynamicCourseColor(courseCode, m.courses?.accent_color, m.courses?.bg_color);
    if (!grouped[courseCode]) {
      grouped[courseCode] = {
        id: m.courses?.id || courseCode,
        code: courseCode,
        title: m.courses?.title || courseCode,
        instructor: m.courses?.instructor || 'Instructor',
        color: courseColors.color,
        bgColor: courseColors.bgColor,
        documents: [],
      };
    }
    grouped[courseCode].documents.push({
      id: m.id,
      name: m.title,
      size: m.file_size || 'Unknown',
      date: formatDate(m.created_at),
      author: m.profiles?.full_name || 'Course Rep',
      type: getFileType(m.file_url),
      file_url: m.file_url,
    });
  });

  const groups = Object.values(grouped);
  const expanded: Record<string, boolean> = {};
  groups.forEach((g) => { expanded[g.code] = true; });
  return { groups, expanded };
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function CourseDocumentsScreen() {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCourses, setExpandedCourses] = useState<Record<string, boolean>>({});
  const [activeTab, setActiveTab] = useState<'all' | 'offline'>('all');
  const [offlineMap, setOfflineMap] = useState<Record<string, OfflineFileRecord>>({});
  const [downloadProgressMap, setDownloadProgressMap] = useState<Record<string, number>>({});
  const [storageStats, setStorageStats] = useState({ totalBytes: 0, formattedSize: '0 B', fileCount: 0 });
  const [selectedDoc, setSelectedDoc] = useState<DocumentModalData | null>(null);

  const { user, role } = useAuth();
  const { colors, isDarkMode } = useTheme();
  const monoBg = isDarkMode ? '#ffffff' : '#000000';
  const monoFg = isDarkMode ? '#000000' : '#ffffff';
  const queryClient = useQueryClient();
  const [confirmPopup, setConfirmPopup] = useState<{
    title: string;
    subtitle: string;
    confirmLabel: string;
    anchor?: PopoverAnchor | null;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [completionModal, setCompletionModal] = useState<{
    title: string;
    subtitle: string;
    anchor?: PopoverAnchor | null;
  } | null>(null);
  const hasJoinedClass = !!(user?.user_metadata?.cohort_code || user?.user_metadata?.class_joined);
  const [classModalVisible, setClassModalVisible] = useState(false);

  const {
    data: materialsData,
    isLoading: loading,
    isRefetching: refreshing,
    refetch,
  } = useQuery<{
    groups: CourseGroup[];
    expanded: Record<string, boolean>;
  }>({
    queryKey: ['courseMaterials', hasJoinedClass],
    queryFn: () => (hasJoinedClass ? fetchMaterialsData() : Promise.resolve({ groups: [], expanded: {} })),
    enabled: hasJoinedClass,
  });
  const refresh = useLogoRefresh(refreshing);

  const refreshStorageStats = useCallback(() => {
    getOfflineStorageStats().then(setStorageStats);
  }, []);

  useEffect(() => {
    if (materialsData?.expanded) {
      setExpandedCourses(materialsData.expanded);
    }
  }, [materialsData?.expanded]);

  const courseGroups = materialsData?.groups ?? [];

  // Load offline map & storage stats on mount
  useEffect(() => {
    getOfflineFilesMap().then(setOfflineMap);
    refreshStorageStats();
  }, [refreshStorageStats]);

  const onRefresh = useCallback(() => {
    refetch();
    refreshStorageStats();
  }, [refetch, refreshStorageStats]);

  const handleDeleteMaterial = async (id: string, courseCode: string, anchor?: PopoverAnchor | null) => {
    setConfirmPopup({
      title: 'Delete Material',
      subtitle: 'Remove this file for all students in the class?',
      confirmLabel: 'Delete Material',
      anchor,
      onConfirm: async () => {
        const { error } = await supabase.from('course_materials').delete().eq('id', id);
        if (error) {
          toast.fromAlert('Error', error.message);
        } else {
          await deleteOfflineFile(id);
          const map = await getOfflineFilesMap();
          setOfflineMap(map);
          refreshStorageStats();
          queryClient.invalidateQueries({ queryKey: ['courseMaterials'] });
          queryClient.invalidateQueries({ queryKey: ['recentFiles'] });
        }
      },
    });
  };

  const handleDownloadOffline = async (doc: Document | DocumentModalData, courseCode: string, anchor?: PopoverAnchor | null) => {
    if (downloadProgressMap[doc.id] !== undefined) return;
    setDownloadProgressMap((prev) => ({ ...prev, [doc.id]: 0.04 }));

    const localUri = await downloadFileOffline(
      doc.id,
      doc.file_url,
      doc.name,
      courseCode,
      (progress) => {
        setDownloadProgressMap((prev) => ({ ...prev, [doc.id]: progress }));
      }
    );
    setDownloadProgressMap((prev) => {
      const next = { ...prev };
      delete next[doc.id];
      return next;
    });

    if (localUri) {
      const map = await getOfflineFilesMap();
      setOfflineMap(map);
      refreshStorageStats();
      setCompletionModal({
        title: 'Saved to Vault',
        subtitle: `'${doc.name}' is now saved for offline reading.`,
        anchor,
      });
    }
  };

  const handleRemoveOffline = async (docId: string, docName: string, anchor?: PopoverAnchor | null) => {
    setConfirmPopup({
      title: 'Remove from Vault',
      subtitle: `Remove "${docName}" from this device's offline storage?`,
      confirmLabel: 'Remove Offline',
      anchor,
      onConfirm: async () => {
        await deleteOfflineFile(docId);
        const map = await getOfflineFilesMap();
        setOfflineMap(map);
        refreshStorageStats();
        if (selectedDoc?.id === docId) {
          setSelectedDoc(null);
        }
      },
    });
  };

  const handleClearAllStorage = (anchor?: PopoverAnchor | null) => {
    if (storageStats.fileCount === 0) return;
    setConfirmPopup({
      title: 'Clear Offline Documents',
      subtitle: `Remove all ${storageStats.fileCount} downloaded files (${storageStats.formattedSize}) from device storage?`,
      confirmLabel: 'Clear All Storage',
      anchor,
      onConfirm: async () => {
        await clearAllOfflineVault();
        setOfflineMap({});
        refreshStorageStats();
      },
    });
  };

  const toggleCourse = (code: string) => {
    setExpandedCourses((prev) => ({ ...prev, [code]: !prev[code] }));
  };

  // Filter
  const filtered = courseGroups
    .map((g) => ({
      ...g,
      documents: g.documents.filter((d) => {
        const matchesSearch =
          d.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          d.author.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesTab = activeTab === 'all' || !!offlineMap[d.id];
        return matchesSearch && matchesTab;
      }),
    }))
    .filter((g) => g.documents.length > 0 || searchQuery === '');

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.cardBorder }]}>
        <HeaderButton accessibilityLabel="Go back"
          style={[styles.backBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <ChevronLeft size={22} color={monoBg} />
        </HeaderButton>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Course Materials</Text>
          <Text style={[styles.headerSub, { color: colors.textSecondary }]}>
            {filtered.reduce((acc, g) => acc + g.documents.length, 0)} files
          </Text>
        </View>
        {role === 'rep' && (
          <TouchableOpacity accessibilityRole="button"
            style={[styles.uploadBtn, { backgroundColor: colors.primary }]}
            onPress={() => router.push('/upload-material')}
            activeOpacity={0.85}
          >
            <Plus size={15} color={colors.onPrimary} />
            <Text style={[styles.uploadBtnText, { color: colors.onPrimary }]}>Upload</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Search & Filter Bar */}
      <View style={[styles.searchRow, { backgroundColor: colors.background }]}>
        <View style={[styles.searchBox, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]}>
          <Search size={16} color={monoBg} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder="Search files or author..."
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        {/* Filter Tabs: All vs Offline */}
        <View style={styles.tabFilterRow}>
          <TouchableOpacity accessibilityRole="button"
            style={[
              styles.tabFilterBtn,
              { backgroundColor: activeTab === 'all' ? colors.primary : colors.inputBg },
            ]}
            onPress={() => setActiveTab('all')}
            activeOpacity={0.8}
          >
            <Text style={[styles.tabFilterBtnText, { color: activeTab === 'all' ? '#ffffff' : colors.textSecondary }]}>
              All Files
            </Text>
          </TouchableOpacity>

          <TouchableOpacity accessibilityRole="button"
            style={[
              styles.tabFilterBtn,
              { backgroundColor: activeTab === 'offline' ? monoBg : colors.inputBg },
            ]}
            onPress={() => setActiveTab('offline')}
            activeOpacity={0.8}
          >
            <HardDrive size={14} color={activeTab === 'offline' ? monoFg : monoBg} style={{ marginRight: 4 }} />
            <Text style={[styles.tabFilterBtnText, { color: activeTab === 'offline' ? monoFg : colors.textSecondary }]}>
              Offline ({Object.keys(offlineMap).length})
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Offline Study materialsStorage Bar */}
      {activeTab === 'offline' && (
        <View
          style={[
            styles.vaultBanner,
            {
              backgroundColor: isDarkMode ? '#141414' : '#f6f6f8',
              borderColor: colors.cardBorder,
            },
          ]}
        >
          <View style={styles.vaultBannerLeft}>
            <IosSquircleIcon
              name="drive"
              color={monoBg}
              iconColor={monoFg}
              size={38}
            />
            <View style={{ flex: 1 }}>
              <Text style={[styles.vaultTitle, { color: colors.text }]}>Offline Study Materials</Text>
              <Text style={[styles.vaultSub, { color: colors.textSecondary }]}>
                {storageStats.fileCount} saved · {storageStats.formattedSize} storage used
              </Text>
            </View>
          </View>
          {storageStats.fileCount > 0 && (
            <TouchableOpacity accessibilityRole="button"
              style={[styles.clearVaultBtn, { backgroundColor: isDarkMode ? '#450a0a' : '#fef2f2' }]}
              onPress={(e) => handleClearAllStorage(getAnchorFromEvent(e))}
              activeOpacity={0.7}
            >
              <Trash2 size={13} color={colors.danger} />
              <Text style={[styles.clearVaultBtnText, { color: colors.danger }]}>Clear Vault</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {loading ? (
        <DocumentsSkeleton count={2} />
      ) : (
        <View style={{ flex: 1 }}>
        <FlatList
          onScroll={refresh.onScroll}
          scrollEventThrottle={16}
          data={filtered}
          keyExtractor={(item, index) => (item.code ? item.code : `course-${index}`)}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          refreshControl={
            <RefreshControl {...refresh.refreshProps} refreshing={refreshing} onRefresh={onRefresh} />
          }
          ListFooterComponent={<View style={{ height: 40 }} />}
          ListEmptyComponent={
            !hasJoinedClass ? (
              <View style={styles.emptyState}>
                <GraduationCap size={44} color={colors.primary} style={{ marginBottom: 10 }} />
                <Text style={[styles.emptyText, { color: colors.text }]}>No Classroom Joined</Text>
                <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                  Your course vault is currently empty. Enter the access code from your Course Rep to access your study materials.
                </Text>
                <TouchableOpacity accessibilityRole="button"
                  style={{
                    marginTop: 16,
                    backgroundColor: colors.primary,
                    paddingHorizontal: 20,
                    paddingVertical: 12,
                    borderRadius: 14,
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}
                  onPress={() => setClassModalVisible(true)}
                >
                  <KeyRound size={16} color={colors.onPrimary} style={{ marginRight: 8 }} />
                  <Text style={{ color: colors.onPrimary, fontWeight: '700', fontSize: 13.5 }}>Enter Class Access Code</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.emptyState}>
                <Text style={styles.emptyIcon}>📂</Text>
                <Text style={[styles.emptyText, { color: colors.text }]}>
                  {activeTab === 'offline' ? 'No Offline Files Yet' : 'No materials uploaded yet'}
                </Text>
                <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                  {activeTab === 'offline'
                    ? 'Tap any course document to preview or save it for instant offline reading.'
                    : role === 'rep'
                    ? 'Tap Upload to share the first lecture notes or slides with your class.'
                    : 'Pull down to refresh or check back later.'}
                </Text>
              </View>
            )
          }
          renderItem={({ item: group }) => {
            const isExpanded = !!expandedCourses[group.code];
            return (
              <View style={[styles.courseCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
                {/* Course Header */}
                <TouchableOpacity accessibilityRole="button"
                  style={styles.courseHeader}
                  onPress={() => toggleCourse(group.code)}
                  activeOpacity={0.8}
                >
                  <IosSquircleIcon
                    name="folder"
                    color={monoBg}
                    iconColor={monoFg}
                    size={42}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.courseCode, { color: group.color }]}>{group.code}</Text>
                    <Text style={[styles.courseTitle, { color: colors.text }]}>{group.title}</Text>
                    <Text style={[styles.courseInstructor, { color: colors.textSecondary }]}>
                      {group.instructor} • {group.documents.length} file{group.documents.length !== 1 ? 's' : ''}
                    </Text>
                  </View>
                  {isExpanded
                    ? <ChevronUp size={18} color={monoBg} />
                    : <ChevronDown size={18} color={monoBg} />
                  }
                </TouchableOpacity>

                {/* Documents List */}
                {isExpanded && (
                  <View style={[styles.docsList, { borderTopColor: colors.cardBorder }]}>
                    {group.documents.map((doc, i) => {
                      const isDownloaded = !!offlineMap[doc.id];
                      const downloadProgress = downloadProgressMap[doc.id];
                      const isDownloading = downloadProgress !== undefined;
                      return (
                        <View key={doc.id}>
                          {i > 0 && <View style={[styles.docDivider, { backgroundColor: colors.cardBorder }]} />}
                          <SwipeToDelete
                            enabled={role === 'rep' || isDownloaded}
                            label={role === 'rep' ? 'Delete' : 'Remove'}
                            onDelete={(close) => {
                              close();
                              if (role === 'rep') handleDeleteMaterial(doc.id, group.code);
                              else handleRemoveOffline(doc.id, doc.name);
                            }}
                          >
                          <PressableScale accessibilityRole="button"
                            style={[styles.docRow, { backgroundColor: colors.card }]}
                            onPress={() => {
                              router.push({
                                pathname: '/document-reader',
                                params: {
                                  docId: doc.id,
                                  url: doc.file_url,
                                  name: doc.name,
                                  courseCode: group.code,
                                  courseColor: group.color,
                                  courseBgColor: group.bgColor,
                                  size: doc.size,
                                  date: doc.date,
                                  author: doc.author,
                                },
                              });
                            }}
                            onLongPress={() => {
                              setSelectedDoc({
                                ...doc,
                                courseCode: group.code,
                                courseColor: group.color,
                                courseBgColor: group.bgColor,
                              });
                            }}
                            activeOpacity={0.75}
                          >
                            <IosSquircleIcon
                              name={getFileSquircleName(doc.type)}
                              color={monoBg}
                              iconColor={monoFg}
                              size={40}
                            />
                            <View style={{ flex: 1 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Text style={[styles.docName, { color: colors.text, flex: 1 }]} numberOfLines={1}>
                                  {doc.name}
                                </Text>
                                {isDownloaded && (
                                  <View style={[styles.offlineBadge, { backgroundColor: isDarkMode ? '#1c1c1e' : '#f4f4f7' }]}>
                                    <CheckCircle2 size={10} color={colors.mintText} />
                                    <Text style={[styles.offlineBadgeText, { color: colors.mintText }]}>Offline</Text>
                                  </View>
                                )}
                              </View>
                              <Text style={[styles.docMeta, { color: colors.textMuted }]}>
                                {doc.size} • {doc.author} • {doc.date}
                              </Text>
                            </View>

                            <View style={styles.docActions}>
                              {/* Details Info Icon */}
                              <TouchableOpacity accessibilityRole="button"
                                style={styles.actionBtn}
                                onPress={() => {
                                  setSelectedDoc({
                                    ...doc,
                                    courseCode: group.code,
                                    courseColor: group.color,
                                    courseBgColor: group.bgColor,
                                  });
                                }}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                              >
                                <IosSquircleIcon
                                  name="info"
                                  color={monoBg}
                                  iconColor={monoFg}
                                  size={30}
                                />
                              </TouchableOpacity>

                              {/* Download / Saved Button */}
                              <TouchableOpacity accessibilityRole="button"
                                style={styles.actionBtn}
                                accessibilityLabel={isDownloaded ? 'Saved offline. Swipe left to remove.' : 'Download for offline'}
                                onPress={(e) => handleDownloadOffline(doc, group.code, getAnchorFromEvent(e))}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                disabled={isDownloading || isDownloaded}
                              >
                                {isDownloading ? (
                                  <CircularDownloadProgress
                                    progress={downloadProgress ?? 0.04}
                                    size={30}
                                    color={monoBg}
                                    textColor={monoBg}
                                    trackColor={isDarkMode ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.14)'}
                                    backgroundColor={isDarkMode ? '#1a1a1f' : '#f4f4f7'}
                                  />
                                ) : (
                                  <IosSquircleIcon
                                    name={isDownloaded ? 'check-circle' : 'download'}
                                    color={monoBg}
                                    iconColor={monoFg}
                                    size={30}
                                  />
                                )}
                              </TouchableOpacity>

                            </View>
                          </PressableScale>
                          </SwipeToDelete>
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            );
          }}
        />
          {refresh.indicator}
        </View>
      )}

      {/* Document Details & Reader Modal */}
      <DocumentDetailsModal
        visible={!!selectedDoc}
        document={selectedDoc}
        isOffline={selectedDoc ? !!offlineMap[selectedDoc.id] : false}
        isDownloading={selectedDoc ? downloadProgressMap[selectedDoc.id] !== undefined : false}
        downloadProgress={selectedDoc ? downloadProgressMap[selectedDoc.id] ?? null : null}
        isRep={role === 'rep'}
        onClose={() => setSelectedDoc(null)}
        onDownload={() => {
          if (selectedDoc) {
            handleDownloadOffline(selectedDoc, selectedDoc.courseCode);
          }
        }}
        onRemoveOffline={() => {
          if (selectedDoc) {
            handleRemoveOffline(selectedDoc.id, selectedDoc.name);
          }
        }}
        onDeleteMaterial={
          role === 'rep' && selectedDoc
            ? () => {
                const docToDelete = selectedDoc;
                setSelectedDoc(null);
                handleDeleteMaterial(docToDelete.id, docToDelete.courseCode);
              }
            : undefined
        }
      />

      <GlassActionModal
        visible={!!confirmPopup}
        anchor={confirmPopup?.anchor}
        onClose={() => setConfirmPopup(null)}
        previewTitle={confirmPopup?.title}
        previewSubtitle={confirmPopup?.subtitle}
        actions={
          confirmPopup
            ? [
                {
                  key: 'confirm',
                  label: confirmPopup.confirmLabel,
                  destructive: true,
                  icon: <Trash2 size={19} color={colors.danger} />,
                  onPress: confirmPopup.onConfirm,
                },
                {
                  key: 'cancel',
                  label: 'Cancel',
                  dividerBefore: true,
                  icon: <X size={19} color={colors.textSecondary} />,
                  onPress: () => setConfirmPopup(null),
                },
              ]
            : []
        }
      />
      <GlassActionModal
        visible={!!completionModal}
        anchor={completionModal?.anchor}
        onClose={() => setCompletionModal(null)}
        previewTitle={completionModal?.title}
        previewSubtitle={completionModal?.subtitle}
        actions={
          completionModal
            ? [
                {
                  key: 'done',
                  label: 'Done',
                  icon: <CheckCircle2 size={19} color={colors.success} />,
                  onPress: () => setCompletionModal(null),
                },
              ]
            : []
        }
      />

      {/* Class Access Code Modal for Instant Enrollment */}
      <ClassAccessModal
        visible={classModalVisible}
        onClose={() => setClassModalVisible(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['courseMaterials'] });
        }}
        userId={user?.id}
      />
    </SafeAreaView>
  );
}
