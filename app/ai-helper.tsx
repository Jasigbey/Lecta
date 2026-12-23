import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
  Platform,
  TouchableOpacity,
  StyleSheet,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, History, Trash2, X } from 'lucide-react-native';
import Reanimated, { FadeIn, FadeOut } from 'react-native-reanimated';
import * as LegacyFS from 'expo-file-system/legacy';
import { router } from 'expo-router';
import { safeStorage } from '../lib/storage';
import { useTheme, softCardStyle } from '../context/ThemeContext';
import { Logo3D } from '../components/common/Logo3D';
import { useAuth } from '../context/AuthContext';
import { callGemini, streamGemini, GeminiMessage, GeminiAttachment } from '../lib/gemini';
import { pickChatImage, pickChatDocument } from '../lib/chat-attachments';
import { ChatMessage, ChatSession, ChatAttachment } from '../types/ai';
import { AiMessageItem } from '../components/ai/AiMessageItem';
import { AiInputBar } from '../components/ai/AiInputBar';
import { AiAttachModal } from '../components/ai/AiAttachModal';
import { CourseMaterialPickerModal } from '../components/ai/CourseMaterialPickerModal';
import { AiHistoryModal } from '../components/ai/AiHistoryModal';
import { QuickPrompts } from '../components/ai/QuickPrompts';
import { useCourses } from '../lib/courses-data';
import { GlassActionModal, PopoverAnchor } from '../components/common/GlassActionModal';
import { BubbleDotsLoader } from '../components/common/BubbleDotsLoader';
import { safeJsonParse } from '../lib/safe-json';
import { log } from '../lib/logger';
import { toast } from '../lib/toast';

const SESSIONS_STORAGE_KEY = '@lecta_ai_study_sessions_v2';

function formatTime(date: Date = new Date()) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function AIHelperScreen() {
  const { colors, isDarkMode } = useTheme();
  const softCard = softCardStyle(colors, isDarkMode);

  // First visit: point out where past chats live, then fade the tip away.
  const [showHistoryTip, setShowHistoryTip] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    safeStorage.getItem('@lecta_ai_history_tip_seen').then((seen) => {
      if (seen === '1') return;
      setShowHistoryTip(true);
      safeStorage.setItem('@lecta_ai_history_tip_seen', '1').catch(() => {});
      timer = setTimeout(() => setShowHistoryTip(false), 4000);
    });
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, []);
  const { user } = useAuth();
  const { data: dbCourses = [] } = useCourses();
  const flatListRef = useRef<FlatList<ChatMessage>>(null);
  const textInputRef = useRef<any>(null);

  const studentName =
    user?.user_metadata?.full_name?.split(' ')[0] ||
    user?.email?.split('@')[0] ||
    'there';

  const initialGreeting = `Hi ${studentName}! I'm your Echo AI Study Assistant powered by Gemini.

I can help you:
• Summarize lecture notes & textbooks
• Break down difficult course concepts
• Create study schedules & exam revision plans
• Generate practice quizzes & flashcards

What are we studying today?`;

  const createInitialSession = (id = `session_${Date.now()}`): ChatSession => ({
    id,
    title: 'New Study Chat',
    updatedAt: Date.now(),
    messages: [
      {
        id: 'welcome',
        sender: 'ai',
        text: initialGreeting,
        timestamp: formatTime(),
      },
    ],
  });

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string>('');
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showMaterialPicker, setShowMaterialPicker] = useState(false);
  const [attachAnchor, setAttachAnchor] = useState<PopoverAnchor | null>(null);
  const [pendingAttachment, setPendingAttachment] = useState<ChatAttachment | null>(null);
  const [pendingDeleteSessionId, setPendingDeleteSessionId] = useState<string | null>(null);
  const [deleteSessionAnchor, setDeleteSessionAnchor] = useState<PopoverAnchor | null>(null);

  const getBase64FromUri = async (uri: string): Promise<string> => {
    try {
      if (uri.startsWith('data:')) {
        return uri.split(',')[1] || '';
      }
      return await LegacyFS.readAsStringAsync(uri, {
        encoding: LegacyFS.EncodingType.Base64,
      });
    } catch (e) {
      log.warn('Failed reading base64:', e);
      return '';
    }
  };

  const handlePickImage = async (fromCamera: boolean) => {
    setShowAttachMenu(false);
    if (Platform.OS !== 'web') {
      await new Promise((r) => setTimeout(r, Platform.OS === 'android' ? 300 : 150));
    }
    try {
      const picked = await pickChatImage(fromCamera);
      if (!picked) return;
      const b64 = await getBase64FromUri(picked.uri);
      setPendingAttachment({
        uri: picked.uri,
        name: picked.name,
        mimeType: picked.mimeType || 'image/jpeg',
        type: 'image',
        base64Data: b64,
      });
    } catch (err: any) {
      toast.fromAlert('Photo Error', err?.message || 'Could not attach image');
    }
  };

  const handlePickDocument = async () => {
    setShowAttachMenu(false);
    if (Platform.OS !== 'web') {
      await new Promise((r) => setTimeout(r, Platform.OS === 'android' ? 300 : 150));
    }
    try {
      const picked = await pickChatDocument();
      if (!picked) return;
      const b64 = await getBase64FromUri(picked.uri);
      setPendingAttachment({
        uri: picked.uri,
        name: picked.name,
        mimeType: picked.mimeType || 'application/pdf',
        type: 'document',
        base64Data: b64,
      });
    } catch (err: any) {
      toast.fromAlert('Document Error', err?.message || 'Could not attach file');
    }
  };

  useEffect(() => {
    loadSessions();
  }, []);

  const loadSessions = async () => {
    try {
      const stored = await safeStorage.getItem(SESSIONS_STORAGE_KEY);
      if (stored) {
        const parsed: ChatSession[] = safeJsonParse(stored, []);
        if (parsed.length > 0) {
          setSessions(parsed);
          setCurrentSessionId(parsed[0].id);
          setChat(parsed[0].messages);
          return;
        }
      }
      const initial = createInitialSession();
      setSessions([initial]);
      setCurrentSessionId(initial.id);
      setChat(initial.messages);
      await safeStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify([initial]));
    } catch (err) {
      log.error('Error loading AI sessions:', err);
      const initial = createInitialSession();
      setSessions([initial]);
      setCurrentSessionId(initial.id);
      setChat(initial.messages);
    }
  };

  const persistSessions = async (updatedSessions: ChatSession[]) => {
    try {
      await safeStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(updatedSessions));
    } catch (err) {
      log.error('Failed to save AI sessions:', err);
    }
  };

  const updateSessionsWithChat = (newChat: ChatMessage[], newTitle?: string) => {
    setSessions((prev) => {
      const updated = prev.map((s) => {
        if (s.id === currentSessionId) {
          return {
            ...s,
            title: newTitle || s.title,
            updatedAt: Date.now(),
            messages: newChat,
          };
        }
        return s;
      });
      persistSessions(updated);
      return updated;
    });
  };

  const handleSend = async (forcedText?: string) => {
    const textToSend = (forcedText !== undefined ? forcedText : message).trim();
    const currentAttachment = pendingAttachment;

    if (!textToSend && !currentAttachment) return;
    if (loading) return;

    setMessage('');
    setPendingAttachment(null);

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: 'user',
      text: textToSend || (currentAttachment ? `[Attached ${currentAttachment.name}]` : ''),
      timestamp: formatTime(),
      attachment: currentAttachment
        ? {
            uri: currentAttachment.uri,
            name: currentAttachment.name,
            mimeType: currentAttachment.mimeType,
            type: currentAttachment.type,
          }
        : undefined,
    };

    const updatedChat = [...chat, userMsg];
    setChat(updatedChat);

    const isFirstUserMessage =
      chat.filter((m) => m.sender === 'user').length === 0;
    const generatedTitle = isFirstUserMessage
      ? textToSend.slice(0, 32) + (textToSend.length > 32 ? '...' : '')
      : undefined;

    const aiMsgId = `ai_${Date.now()}`;
    const aiPlaceholder: ChatMessage = {
      id: aiMsgId,
      sender: 'ai',
      text: '',
      timestamp: formatTime(),
    };

    const chatWithPlaceholder = [...updatedChat, aiPlaceholder];
    setChat(chatWithPlaceholder);
    updateSessionsWithChat(updatedChat, generatedTitle);
    setLoading(true);

    setTimeout(() => {
      flatListRef.current?.scrollToEnd({ animated: true });
    }, 100);

    try {
      const historyForApi: GeminiMessage[] = updatedChat
        .slice(0, -1)
        .filter((m) => !m.isError && m.text && m.text.trim().length > 0)
        .map((m) => ({
          role: m.sender === 'user' ? 'user' : 'model',
          text: m.text,
        }));

      let apiAttachment: GeminiAttachment | undefined;
      if (currentAttachment?.base64Data) {
        apiAttachment = {
          base64Data: currentAttachment.base64Data,
          mimeType: currentAttachment.mimeType,
          fileName: currentAttachment.name,
        };
      }

      let latestFullText = '';

      const activeCoursesForAi = dbCourses.map((c) => ({
        code: c.code,
        title: c.title,
      }));

      const aiResponseText = await streamGemini(
        historyForApi,
        textToSend || 'Analyze this attachment and help me understand its key concepts.',
        apiAttachment,
        (_chunk, accumulated) => {
          latestFullText = accumulated;
          setLoading(false);
          setChat((prev) =>
            prev.map((m) => (m.id === aiMsgId ? { ...m, text: accumulated } : m))
          );
          flatListRef.current?.scrollToEnd({ animated: true });
        },
        activeCoursesForAi
      );

      const resolvedText = aiResponseText || latestFullText;

      setChat((prev) => {
        const finalChat = prev.map((m) =>
          m.id === aiMsgId ? { ...m, text: resolvedText } : m
        );
        updateSessionsWithChat(finalChat, generatedTitle);
        return finalChat;
      });
    } catch (err: any) {
      log.error('AI chat error:', err);
      const errorMsg: ChatMessage = {
        id: aiMsgId,
        sender: 'ai',
        text: err?.message || 'Sorry, I ran into an issue connecting to Gemini. Please try again.',
        timestamp: formatTime(),
        isError: true,
      };
      const errorChat = updatedChat.concat(errorMsg);
      setChat(errorChat);
      updateSessionsWithChat(errorChat);
    } finally {
      setLoading(false);
    }
  };

  const handleQuizMe = (contextText: string) => {
    const topicSummary = contextText.replace(/\n+/g, ' ').slice(0, 200);
    const quizPrompt = `Generate a 3-question multiple choice revision quiz to test my understanding of:\n"${topicSummary}"\n\nFormat each with: Question, Options A to D, and the Answer with a 1-sentence explanation.`;
    handleSend(quizPrompt);
  };

  const handleStartNewChat = () => {
    const newSession = createInitialSession();
    const updated = [newSession, ...sessions];
    setSessions(updated);
    setCurrentSessionId(newSession.id);
    setChat(newSession.messages);
    setMessage('');
    setShowHistoryModal(false);
    persistSessions(updated);
  };

  const handleSelectSession = (session: ChatSession) => {
    setCurrentSessionId(session.id);
    setChat(session.messages);
    setShowHistoryModal(false);
  };

  const handleDeleteSession = (sessionId: string, anchor?: PopoverAnchor | null) => {
    setDeleteSessionAnchor(anchor ?? null);
    setPendingDeleteSessionId(sessionId);
  };

  const confirmDeleteSession = () => {
    if (!pendingDeleteSessionId) return;
    const filtered = sessions.filter((s) => s.id !== pendingDeleteSessionId);
    if (filtered.length === 0) {
      const fresh = createInitialSession();
      setSessions([fresh]);
      setCurrentSessionId(fresh.id);
      setChat(fresh.messages);
      persistSessions([fresh]);
    } else {
      setSessions(filtered);
      if (currentSessionId === pendingDeleteSessionId) {
        setCurrentSessionId(filtered[0].id);
        setChat(filtered[0].messages);
      }
      persistSessions(filtered);
    }
  };

  const handleCopy = (msg: ChatMessage) => {
    try {
      if (typeof navigator !== 'undefined' && (navigator as any).clipboard?.writeText) {
        (navigator as any).clipboard.writeText(msg.text);
      }
    } catch (_) {}
    setCopiedId(msg.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const currentTitle =
    sessions.find((s) => s.id === currentSessionId)?.title || 'Study Assistant';

  const renderAiMessageItem = useCallback(
    ({ item }: { item: ChatMessage }) => (
      <AiMessageItem
        message={item}
        colors={colors}
        isDarkMode={isDarkMode}
        copiedId={copiedId}
        onCopy={handleCopy}
        onQuizMe={handleQuizMe}
      />
    ),
    [colors, isDarkMode, copiedId, handleCopy, handleQuizMe]
  );

  // Once the student says something, the welcome note and suggestions step aside.
  const hasStarted = chat.some((m) => m.sender === 'user');
  const visibleChat = hasStarted ? chat.filter((m) => m.id !== 'welcome') : chat;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={['top', 'bottom']}
    >
      {/* Floating header: round buttons, the AI's avatar and a name/status pill */}
      <View style={styles.header} pointerEvents="box-none">
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={[styles.roundBtn, softCard]}
          onPress={() => router.back()}
          activeOpacity={0.75}
        >
          <ArrowLeft size={22} color={colors.text} strokeWidth={2} />
        </TouchableOpacity>

        <View style={styles.avatarCol} pointerEvents="none">
          <Logo3D size={64} animated={loading} />
          <View style={[styles.namePill, softCard]}>
            <Text style={[styles.nameText, { color: colors.text }]}>Echo AI</Text>
            <Text style={[styles.statusText, { color: colors.textMuted }]}>
              {loading ? 'is thinking' : 'Ready to help'}
            </Text>
          </View>
        </View>

        <View style={styles.rightCol}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Past chats"
            style={[styles.roundBtn, softCard]}
            onPress={() => {
              setShowHistoryTip(false);
              setShowHistoryModal(true);
            }}
            activeOpacity={0.75}
          >
            <History size={22} color={colors.text} strokeWidth={1.9} />
          </TouchableOpacity>
          {showHistoryTip && (
            <Reanimated.View entering={FadeIn.duration(260)} exiting={FadeOut.duration(200)} style={styles.tipWrap} pointerEvents="none">
              <View style={[styles.tipArrow, { borderBottomColor: colors.primary }]} />
              <View style={[styles.tip, { backgroundColor: colors.primary }]}>
                <Text style={[styles.tipText, { color: colors.onPrimary }]}>Past chats</Text>
              </View>
            </Reanimated.View>
          )}
        </View>
      </View>

      <FlatList
        ref={flatListRef}
        data={visibleChat}
        keyExtractor={(item) => item.id}
        renderItem={renderAiMessageItem}
        style={styles.chatArea}
        contentContainerStyle={styles.chatContent}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={10}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
        ListFooterComponent={
          <>
            {loading && !chat.some((m) => m.sender === 'ai' && !m.text && !m.isError) && (
              <View style={styles.aiLoadingRow}>
                <BubbleDotsLoader
                  dotColor={isDarkMode ? '#d4d4d8' : '#3f3f46'}
                  dotSize={9}
                  bubbleBackgroundColor={isDarkMode ? 'rgba(255,255,255,0.08)' : '#ebebf0'}
                  borderColor="transparent"
                  style={styles.thinkingBubble}
                />
              </View>
            )}

            {!hasStarted && !loading && (
              <QuickPrompts
                colors={colors}
                courses={dbCourses}
                onSelectPrompt={(prompt) => {
                  setMessage(prompt);
                  setTimeout(() => textInputRef.current?.focus(), 50);
                }}
              />
            )}
          </>
        }
      />

      <AiInputBar
        ref={textInputRef}
        message={message}
        onChangeMessage={setMessage}
        onSend={() => handleSend()}
        loading={loading}
        onOpenAttach={(anchor) => {
          setAttachAnchor(anchor ?? null);
          setShowAttachMenu(true);
        }}
        pendingAttachment={pendingAttachment}
        onRemoveAttachment={() => setPendingAttachment(null)}
        colors={colors}
      />

      <AiAttachModal
        visible={showAttachMenu}
        anchor={attachAnchor}
        onClose={() => setShowAttachMenu(false)}
        onPickCamera={() => handlePickImage(true)}
        onPickGallery={() => handlePickImage(false)}
        onPickCourseMaterial={() => setShowMaterialPicker(true)}
        onPickDoc={handlePickDocument}
        colors={colors}
      />

      <CourseMaterialPickerModal
        visible={showMaterialPicker}
        onClose={() => setShowMaterialPicker(false)}
        onSelectMaterial={(attachment) => setPendingAttachment(attachment)}
        colors={colors}
        isDarkMode={isDarkMode}
      />

      <AiHistoryModal
        visible={showHistoryModal}
        onClose={() => setShowHistoryModal(false)}
        sessions={sessions}
        currentSessionId={currentSessionId}
        onSelectSession={handleSelectSession}
        onDeleteSession={handleDeleteSession}
        onStartNewChat={handleStartNewChat}
        colors={colors}
        isDarkMode={isDarkMode}
      />

      <GlassActionModal
        visible={!!pendingDeleteSessionId}
        anchor={deleteSessionAnchor}
        onClose={() => setPendingDeleteSessionId(null)}
        previewTitle="Delete Study Chat"
        previewSubtitle="Remove this study conversation permanently?"
        actions={[
          {
            key: 'delete',
            label: 'Delete Chat',
            destructive: true,
            icon: <Trash2 size={19} color={colors.danger} />,
            onPress: confirmDeleteSession,
          },
          {
            key: 'cancel',
            label: 'Cancel',
            dividerBefore: true,
            icon: <X size={19} color={colors.textSecondary} />,
            onPress: () => setPendingDeleteSessionId(null),
          },
        ]}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 6,
  },
  roundBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarCol: {
    alignItems: 'center',
    marginTop: 2,
  },
  namePill: {
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 18,
    marginTop: -6,
  },
  nameText: {
    fontSize: 16,
    fontWeight: '600',
  },
  statusText: {
    fontSize: 14,
    marginTop: 1,
  },
  rightCol: {
    alignItems: 'flex-end',
    width: 52,
  },
  tipWrap: {
    position: 'absolute',
    top: 58,
    right: 0,
    alignItems: 'flex-end',
  },
  tipArrow: {
    width: 0,
    height: 0,
    marginRight: 19,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderBottomWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  tip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  tipText: {
    fontSize: 15,
    fontWeight: '500',
  },
  thinkingBubble: {
    borderRadius: 24,
    borderBottomLeftRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  chatArea: {
    flex: 1,
  },
  chatContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 16,
  },
  aiLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    width: '100%',
    marginBottom: 16,
  },
});
