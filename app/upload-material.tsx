import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  StatusBar,
  Platform,
  KeyboardAvoidingView,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  Upload,
  Paperclip,
  CheckCircle2,
  ChevronDown,
  X,
  FileText,
  File,
  Plus,
} from 'lucide-react-native';
import { Books3D as BookOpen } from '../components/common/Emoji3D';
import { router } from 'expo-router';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import { makeStorageRef, MATERIALS_BUCKET } from '../lib/chat-files';
import * as DocumentPicker from 'expo-document-picker';
import * as LegacyFS from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import { sendInstantNotification } from '../lib/notifications';
import { useCourses, Course } from '../lib/courses-data';
import { CreateCourseModal } from '../components/courses/CreateCourseModal';
import { GlassActionModal, PopoverAnchor, getAnchorFromEvent } from '../components/common/GlassActionModal';
import { ArcSpinner } from '../components/common/ArcSpinner';
import { HeaderButton } from '../components/common/HeaderButton';
import { log } from '../lib/logger';
import { toast } from '../lib/toast';

type FileType = 'pdf' | 'pptx' | 'docx' | 'zip' | 'other';

const fileTypeOptions: { value: FileType; label: string; ext: string }[] = [
  { value: 'pdf',   label: 'PDF Document',      ext: '.pdf'  },
  { value: 'pptx',  label: 'PowerPoint Slides', ext: '.pptx' },
  { value: 'docx',  label: 'Word Document',     ext: '.docx' },
  { value: 'zip',   label: 'ZIP Archive',       ext: '.zip'  },
  { value: 'other', label: 'Other',             ext: ''      },
];

function getFileIcon(type: FileType | null, color: string) {
  if (type === 'pptx') return <BookOpen size={22} color={color} />;
  if (type === 'zip')  return <File     size={22} color={color} />;
  return <FileText size={22} color={color} />;
}

export default function UploadMaterialScreen() {
  const { colors, isDarkMode } = useTheme();
  const queryClient = useQueryClient();

  const { data: courses = [] } = useCourses();
  const [showCreateCourseModal, setShowCreateCourseModal] = useState(false);
  const [title, setTitle]               = useState('');
  const [description, setDescription]   = useState('');
  const [selectedCourse, setSelectedCourse] = useState<string | null>(null);
  const [selectedType, setSelectedType]     = useState<FileType | null>(null);
  const [attachment, setAttachment]         = useState<string | null>(null);

  const [showCoursePicker, setShowCoursePicker] = useState(false);
  const [showTypePicker, setShowTypePicker]     = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pickedFileUri, setPickedFileUri]   = useState<string | null>(null);
  const [pickedFileName, setPickedFileName] = useState<string | null>(null);
  const [pickedFileSize, setPickedFileSize] = useState<string>('Unknown');
  const [pickedFileMimeType, setPickedFileMimeType] = useState<string>('application/octet-stream');
  const [uploadDoneModal, setUploadDoneModal] = useState<{
    title: string;
    subtitle: string;
    anchor?: PopoverAnchor | null;
  } | null>(null);

  const course       = courses.find((c) => c.code === selectedCourse);
  const fileTypeInfo = fileTypeOptions.find((f) => f.value === selectedType);
  const isValid      = !!selectedCourse && !!selectedType && !!pickedFileUri;

  const handlePickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });

      if (result.canceled) return;

      const asset = result.assets[0];
      const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB limit to prevent Base64 memory exhaustion

      if (asset.size && asset.size > MAX_FILE_SIZE_BYTES) {
        toast.fromAlert('File Too Large', `The selected file is ${(asset.size / (1024 * 1024)).toFixed(1)} MB. The maximum upload size is 25 MB to protect mobile device memory.`);
        return;
      }

      setPickedFileUri(asset.uri);
      setPickedFileName(asset.name);
      setAttachment(asset.name);
      setPickedFileMimeType(asset.mimeType || 'application/octet-stream');

      // Format file size
      if (asset.size) {
        const kb = asset.size / 1024;
        const mb = kb / 1024;
        setPickedFileSize(mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(kb)} KB`);
      }

      // Auto-detect file type
      const ext = asset.name.split('.').pop()?.toLowerCase();
      if (ext === 'pdf') setSelectedType('pdf');
      else if (ext === 'pptx' || ext === 'ppt') setSelectedType('pptx');
      else if (ext === 'docx' || ext === 'doc') setSelectedType('docx');
      else if (ext === 'zip') setSelectedType('zip');
      else setSelectedType('other');
    } catch (e) {
      toast.fromAlert('Error', 'Failed to pick file.');
    }
  };

  const handleUpload = async (anchor?: PopoverAnchor | null) => {
    if (!isValid) {
      toast.fromAlert('Missing Fields', 'Please select a course, file type, and attach a file before uploading.');
      return;
    }

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      toast.fromAlert('Error', 'You must be logged in to upload materials.');
      return;
    }

    setUploading(true);

    // Find course_id dynamically from courses table
    let courseId: string | null = course?.id || null;
    if (!courseId) {
      try {
        const { data: courseData } = await supabase
          .from('courses')
          .select('id')
          .eq('code', selectedCourse)
          .maybeSingle();
        courseId = courseData?.id || null;
      } catch (_) {}
    }

    let fileUrl = '';

    // Upload file to Supabase Storage
    if (pickedFileUri) {
      const fileName = pickedFileName || `file_${Date.now()}`;
      const storagePath = `materials/${user.id}/${Date.now()}_${fileName}`;

      let fileData: any;

      try {
        if (Platform.OS === 'web') {
          const response = await fetch(pickedFileUri);
          fileData = await response.blob();
        } else {
          // Read file as Base64 on Android/iOS
          const base64 = await LegacyFS.readAsStringAsync(pickedFileUri, {
            encoding: LegacyFS.EncodingType.Base64,
          });
          // Decode Base64 to ArrayBuffer (official Supabase React Native format)
          fileData = decode(base64);
        }
      } catch (readErr: any) {
        setUploading(false);
        log.error('File read error:', readErr);
        toast.fromAlert('Upload Failed', 'Could not read the selected file.');
        return;
      }

      const { data: storageData, error: storageError } = await supabase.storage
        .from('course-materials')
        .upload(storagePath, fileData, {
          contentType: pickedFileMimeType || 'application/octet-stream',
          upsert: false,
        });

      if (storageError) {
        setUploading(false);
        log.error('Storage Upload Error:', storageError);
        toast.fromAlert('Upload Failed', storageError.message);
        return;
      }

      // Private bucket: store a reference; it's signed when someone opens the file.
      fileUrl = makeStorageRef(MATERIALS_BUCKET, storagePath);
    }

    const { error } = await supabase.from('course_materials').insert({
      course_id: courseId,
      uploaded_by: user.id,
      title: title.trim() || pickedFileName || 'Untitled',
      description: description.trim() || null,
      file_url: fileUrl,
      file_size: pickedFileSize,
      file_type: selectedType || 'pdf',
    });

    setUploading(false);

    if (error) {
      log.error('Upload Material Error:', error);
      toast.fromAlert('Upload Failed', error.message);
      return;
    }

    queryClient.invalidateQueries({ queryKey: ['courseMaterials'] });
    queryClient.invalidateQueries({ queryKey: ['recentFiles'] });
    queryClient.invalidateQueries({ queryKey: ['notifications'] });

    // Trigger native pop-up notification on device
    await sendInstantNotification(
      `📁 Material Uploaded: ${title || pickedFileName}`,
      `Shared to ${course?.title || selectedCourse}`,
      { targetRoute: '/documents' }
    );

    setUploadDoneModal({
      title: 'Material Uploaded',
      subtitle: `"${title || pickedFileName}" has been shared to ${course?.title}.`,
      anchor,
    });
  };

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
          <ChevronLeft size={22} color={colors.text} />
        </HeaderButton>

        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Upload Material</Text>
          <Text style={[styles.headerSub, { color: colors.textSecondary }]}>Share files with your class</Text>
        </View>

        <TouchableOpacity accessibilityRole="button"
          style={[styles.uploadHeaderBtn, (!isValid || uploading) && styles.uploadBtnDisabled]}
          onPress={(e) => handleUpload(getAnchorFromEvent(e))}
          activeOpacity={0.8}
          disabled={uploading}
        >
          {uploading ? (
            <ArcSpinner size={15} color="#ffffff" />
          ) : (
            <Upload size={15} color="#ffffff" />
          )}
          <Text style={styles.uploadHeaderBtnText}>
            {uploading ? 'Uploading...' : 'Upload'}
          </Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >

          {/* File Drop Zone */}
          <TouchableOpacity accessibilityRole="button"
            style={[
              styles.dropZone,
              {
                backgroundColor: attachment
                  ? (isDarkMode ? '#0c2a1a' : '#f0fdf4')
                  : (isDarkMode ? colors.card : '#f6f6f8'),
                borderColor: attachment ? colors.success : colors.cardBorder,
              },
            ]}
            onPress={handlePickFile}
            activeOpacity={0.8}
          >
            {attachment ? (
              <>
                <View style={[styles.dropZoneIcon, { backgroundColor: '#dcfce7' }]}>
                  {getFileIcon(selectedType, colors.success)}
                </View>
                <Text style={[styles.dropZoneFileText, { color: colors.success }]} numberOfLines={1}>
                  {attachment}
                </Text>
                <Text style={[styles.dropZoneHint, { color: colors.textMuted }]}>Tap to change file</Text>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close"
                  style={styles.removeAttachBtn}
                  onPress={() => setAttachment(null)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <X size={16} color={colors.danger} />
                </TouchableOpacity>
              </>
            ) : (
              <>
                <View style={[styles.dropZoneIcon, { backgroundColor: isDarkMode ? '#1a1a1a' : '#f4f4f5' }]}>
                  <Paperclip size={28} color={colors.primary} />
                </View>
                <Text style={[styles.dropZoneTitle, { color: colors.text }]}>Tap to attach a file</Text>
                <Text style={[styles.dropZoneHint, { color: colors.textMuted }]}>
                  PDF, PPTX, DOCX, ZIP — up to 50 MB
                </Text>
              </>
            )}
          </TouchableOpacity>

          {/* Course Selector */}
          <Text style={[styles.label, { color: colors.textSecondary }]}>
            Course <Text style={styles.required}>*</Text>
          </Text>
          <TouchableOpacity accessibilityRole="button"
            style={[
              styles.selectorBtn,
              { backgroundColor: colors.card, borderColor: selectedCourse ? (course?.accent_color ?? colors.primary) : colors.cardBorder },
            ]}
            onPress={() => { setShowCoursePicker((v) => !v); setShowTypePicker(false); }}
            activeOpacity={0.8}
          >
            {course && <View style={[styles.courseDot, { backgroundColor: course.accent_color || colors.primary }]} />}
            <Text style={[styles.selectorText, { color: selectedCourse ? colors.text : colors.textMuted }]}>
              {course ? `${course.code} — ${course.title}` : 'Select a course…'}
            </Text>
            <ChevronDown size={18} color={colors.textSecondary} />
          </TouchableOpacity>

          {showCoursePicker && (
            <View style={[styles.pickerDropdown, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
              {courses.length === 0 ? (
                <View style={{ padding: 16, alignItems: 'center' }}>
                  <Text style={{ fontSize: 13, color: colors.textSecondary }}>No courses found in database.</Text>
                </View>
              ) : (
                courses.map((c) => (
                  <TouchableOpacity accessibilityRole="button"
                    key={c.code}
                    style={[
                      styles.pickerOption,
                      selectedCourse === c.code && styles.pickerOptionActive,
                      { borderBottomColor: colors.cardBorder },
                    ]}
                    onPress={() => { setSelectedCourse(c.code); setShowCoursePicker(false); }}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.courseDot, { backgroundColor: c.accent_color || colors.primary }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.pickerOptionCode, { color: c.accent_color || colors.primary }]}>{c.code}</Text>
                      <Text style={[styles.pickerOptionText, { color: colors.text }]}>{c.title}</Text>
                    </View>
                    {selectedCourse === c.code && <CheckCircle2 size={16} color={c.accent_color || colors.primary} />}
                  </TouchableOpacity>
                ))
              )}

              {/* Add New Course Button on the fly */}
              <TouchableOpacity accessibilityRole="button"
                style={[
                  styles.pickerOption,
                  { borderTopWidth: 1, borderTopColor: colors.cardBorder, backgroundColor: isDarkMode ? '#73737320' : '#f4f4f5' },
                ]}
                onPress={() => {
                  setShowCoursePicker(false);
                  setShowCreateCourseModal(true);
                }}
                activeOpacity={0.7}
              >
                <Plus size={16} color={colors.primary} />
                <Text style={{ fontSize: 13, fontWeight: '600', color: colors.primary, marginLeft: 8 }}>
                  + Add New Course
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* File Type Selector */}
          <Text style={[styles.label, { color: colors.textSecondary, marginTop: 18 }]}>
            File Type <Text style={styles.required}>*</Text>
          </Text>
          <TouchableOpacity accessibilityRole="button"
            style={[
              styles.selectorBtn,
              { backgroundColor: colors.card, borderColor: selectedType ? colors.primary : colors.cardBorder },
            ]}
            onPress={() => { setShowTypePicker((v) => !v); setShowCoursePicker(false); }}
            activeOpacity={0.8}
          >
            <Text style={[styles.selectorText, { color: selectedType ? colors.text : colors.textMuted }]}>
              {fileTypeInfo ? `${fileTypeInfo.label} (${fileTypeInfo.ext || 'any'})` : 'Select file type…'}
            </Text>
            <ChevronDown size={18} color={colors.textSecondary} />
          </TouchableOpacity>

          {showTypePicker && (
            <View style={[styles.pickerDropdown, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
              {fileTypeOptions.map((opt) => (
                <TouchableOpacity accessibilityRole="button"
                  key={opt.value}
                  style={[
                    styles.pickerOption,
                    selectedType === opt.value && styles.pickerOptionActive,
                    { borderBottomColor: colors.cardBorder },
                  ]}
                  onPress={() => { setSelectedType(opt.value); setShowTypePicker(false); }}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.pickerOptionText, { color: selectedType === opt.value ? colors.primary : colors.text, flex: 1 }]}>
                    {opt.label}
                    {opt.ext ? <Text style={{ color: colors.textMuted }}> {opt.ext}</Text> : null}
                  </Text>
                  {selectedType === opt.value && <CheckCircle2 size={16} color={colors.primary} />}
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Title (optional) */}
          <Text style={[styles.label, { color: colors.textSecondary, marginTop: 18 }]}>
            Display Title <Text style={[styles.optional, { color: colors.textMuted }]}>(optional)</Text>
          </Text>
          <View style={[styles.inputWrap, { backgroundColor: colors.card, borderColor: title ? colors.primary : colors.cardBorder }]}>
            <TextInput
              style={[styles.textInput, { color: colors.text }]}
              placeholder="e.g. Week 4 Lecture Notes — Trees"
              placeholderTextColor={colors.textMuted}
              value={title}
              onChangeText={setTitle}
              maxLength={100}
              returnKeyType="next"
            />
          </View>
          <Text style={[styles.charCount, { color: colors.textMuted }]}>{title.length}/100</Text>

          {/* Description (optional) */}
          <Text style={[styles.label, { color: colors.textSecondary, marginTop: 14 }]}>
            Description <Text style={[styles.optional, { color: colors.textMuted }]}>(optional)</Text>
          </Text>
          <View style={[styles.inputWrap, styles.descWrap, { backgroundColor: colors.card, borderColor: description ? colors.primary : colors.cardBorder }]}>
            <TextInput
              style={[styles.descInput, { color: colors.text }]}
              placeholder="Add a short description to help classmates…"
              placeholderTextColor={colors.textMuted}
              value={description}
              onChangeText={setDescription}
              multiline
              textAlignVertical="top"
              maxLength={300}
            />
          </View>
          <Text style={[styles.charCount, { color: colors.textMuted }]}>{description.length}/300</Text>

          {/* Summary Preview */}
          {isValid && (
            <View style={[styles.summaryCard, { backgroundColor: colors.card, borderColor: course?.accent_color ?? colors.primary }]}>
              <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>Ready to upload</Text>
              <View style={styles.summaryRow}>
                <View style={[styles.summaryIcon, { backgroundColor: (course?.accent_color ?? colors.primary) + '20' }]}>
                  {getFileIcon(selectedType, course?.accent_color ?? colors.primary)}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.summaryFileName, { color: colors.text }]} numberOfLines={1}>
                    {title || attachment}
                  </Text>
                  <Text style={[styles.summaryCourse, { color: course?.accent_color ?? colors.primary }]}>
                    {course?.code} — {course?.title}
                  </Text>
                  <Text style={[styles.summaryType, { color: colors.textSecondary }]}>
                    {fileTypeInfo?.label}
                  </Text>
                </View>
              </View>
            </View>
          )}

          {/* Upload Button */}
          <TouchableOpacity accessibilityRole="button"
            style={[styles.uploadBottomBtn, (!isValid || uploading) && styles.uploadBtnDisabled]}
            onPress={(e) => handleUpload(getAnchorFromEvent(e))}
            activeOpacity={0.85}
            disabled={uploading}
          >
            {uploading ? (
              <ArcSpinner size={18} color="#ffffff" />
            ) : (
              <Upload size={18} color="#ffffff" />
            )}
            <Text style={styles.uploadBottomText}>
              {uploading ? 'Uploading...' : 'Upload to Course'}
            </Text>
          </TouchableOpacity>

          <View style={{ height: 32 }} />
        </ScrollView>
      </KeyboardAvoidingView>

      <CreateCourseModal
        visible={showCreateCourseModal}
        onClose={() => setShowCreateCourseModal(false)}
        onCourseCreated={(newCourse) => {
          setSelectedCourse(newCourse.code);
        }}
      />

      <GlassActionModal
        visible={!!uploadDoneModal}
        anchor={uploadDoneModal?.anchor}
        onClose={() => setUploadDoneModal(null)}
        previewTitle={uploadDoneModal?.title}
        previewSubtitle={uploadDoneModal?.subtitle}
        actions={[
          {
            key: 'done',
            label: 'Done',
            icon: <CheckCircle2 size={19} color={colors.success} />,
            onPress: () => router.back(),
          },
          {
            key: 'another',
            label: 'Upload Another',
            dividerBefore: true,
            icon: <Plus size={19} color={colors.text} />,
            onPress: () => {
              setTitle('');
              setDescription('');
              setAttachment(null);
              setPickedFileUri(null);
              setPickedFileName(null);
            },
          },
        ]}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },

  /* Header */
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

  uploadHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#171717',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  uploadBtnDisabled: { backgroundColor: '#171717' },
  uploadHeaderBtnText: { fontSize: 13, fontWeight: '700', color: '#ffffff' },

  /* Content */
  content: { paddingHorizontal: 16, paddingTop: 20 },

  /* Drop zone */
  dropZone: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    paddingHorizontal: 20,
    marginBottom: 24,
    position: 'relative',
  },
  dropZoneIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  dropZoneTitle: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  dropZoneFileText: { fontSize: 14, fontWeight: '700', marginBottom: 4, textAlign: 'center' },
  dropZoneHint: { fontSize: 12, fontWeight: '500', textAlign: 'center' },
  removeAttachBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#fee2e2',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Labels */
  label: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  required: { color: '#e0605a' },
  optional: { fontSize: 11, fontWeight: '500', textTransform: 'none' },

  /* Selectors */
  selectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 8,
  },
  selectorText: { flex: 1, fontSize: 15, fontWeight: '500' },
  courseDot: { width: 10, height: 10, borderRadius: 5 },

  pickerDropdown: {
    borderWidth: 1.5,
    borderRadius: 14,
    marginTop: 6,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  pickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
    gap: 10,
  },
  pickerOptionActive: { backgroundColor: '#f4f4f5' },
  pickerOptionCode: { fontSize: 11, fontWeight: '600', letterSpacing: 0.5 },
  pickerOptionText: { fontSize: 14, fontWeight: '600' },

  /* Inputs */
  inputWrap: {
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  textInput: { fontSize: 15, fontWeight: '500', padding: 0 },
  descWrap: { minHeight: 100 },
  descInput: { fontSize: 15, lineHeight: 22, padding: 0, minHeight: 80 },
  charCount: { fontSize: 11, textAlign: 'right', marginTop: 4, marginBottom: 2 },

  /* Summary Card */
  summaryCard: {
    borderWidth: 2,
    borderRadius: 16,
    padding: 16,
    marginTop: 20,
    marginBottom: 16,
  },
  summaryLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 0.2, marginBottom: 12 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  summaryIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryFileName: { fontSize: 14, fontWeight: '600', marginBottom: 3 },
  summaryCourse: { fontSize: 12, fontWeight: '700', marginBottom: 2 },
  summaryType: { fontSize: 12, fontWeight: '500' },

  /* Upload Button */
  uploadBottomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#171717',
    borderRadius: 999,
    paddingVertical: 17,
    shadowColor: '#171717',
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  uploadBottomText: { fontSize: 16, fontWeight: '600', color: '#ffffff' },
});
