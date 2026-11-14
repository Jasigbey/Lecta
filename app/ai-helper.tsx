import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
  Platform,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Sparkles, History, Plus, Trash2, X } from 'lucide-react-native';
import * as LegacyFS from 'expo-file-system/legacy';
import { router } from 'expo-router';
import { safeStorage } from '../lib/storage';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { callGemini, streamGemini, GeminiMessage, GeminiAttachment } from '../lib/gemini';
import { pickChatImage, pickChatDocument } from '../lib/chat-attachments';
import { ChatMessage, ChatSession, ChatAttachment } from '../types/ai';
import { AiMessageItem } from '../components/ai/AiMessageItem';
import { AiInputBar } from '../components/ai/AiInputBar';
import { AiAttachModal } from '../components/ai/AiAttachModal';
import { AiHistoryModal } from '../components/ai/AiHistoryModal';
import { QuickPrompts } from '../components/ai/QuickPrompts';
import { useCourses } from '../lib/courses-data';
import { GlassActionModal, PopoverAnchor } from '../components/common/GlassActionModal';

const SESSIONS_STORAGE_KEY = '@lecta_ai_study_sessions_v2';

function formatTime(date: Date = new Date()) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function AIHelperScreen() {
  const { colors, isDarkMode } = useTheme();
  const { user } = useAuth();
  const { data: dbCourses = [] } = useCourses();
  const flatListRef = useRef<FlatList<ChatMessage>>(null);
  const textInputRef = useRef<any>(null);

  const studentName =
    user?.user_metadata?.full_name?.split(' ')[0] ||
    user?.email?.split('@')[0] ||
    'there';

  const initialGreeting = `Hi ${studentName}! I'm your Lecta AI Study Assistant powered by Gemini.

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
      console.warn('Failed reading base64:', e);
      return '';
    }
  };

  const handlePickImage = async (fromCamera: boolean) => {
    setShowAttachMenu(false);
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
      Alert.alert('Photo Error', err?.message || 'Could not attach image');
    }
  };

  const handlePickDocument = async () => {
    setShowAttachMenu(false);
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
      Alert.alert('Document Error', err?.message || 'Could not attach file');
    }
  };

  useEffect(() => {
    loadSessions();
  }, []);

  const loadSessions = async () => {
    try {
      const stored = await safeStorage.getItem(SESSIONS_STORAGE_KEY);
      if (stored) {
        const parsed: ChatSession[] = JSON.parse(stored);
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
      console.error('Error loading AI sessions:', err);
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
      console.error('Failed to save AI sessions:', err);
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
      console.error('AI chat error:', err);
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

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={['top', 'bottom']}
    >
      <View
        style={[
          styles.header,
          { backgroundColor: colors.background, borderBottomColor: colors.cardBorder },
        ]}
      >
        <TouchableOpacity
          style={[styles.headerIconBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <ArrowLeft size={20} color={colors.text} />
        </TouchableOpacity>

        <View style={styles.headerInfo}>
          <View style={styles.titleRow}>
            <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>
              {currentTitle}
            </Text>
            <View style={[styles.sparkleTag, { backgroundColor: '#eff6ff' }]}>
              <Sparkles size={11} color={colors.primary} />
              <Text style={styles.sparkleTagText}>AI</Text>
            </View>
          </View>
          <Text style={styles.headerSubtitle}>
            {loading ? 'Thinking...' : 'Online • Ready to help'}
          </Text>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={[styles.headerIconBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
            onPress={() => setShowHistoryModal(true)}
            activeOpacity={0.7}
            accessibilityLabel="Past Chats"
          >
            <History size={18} color={colors.text} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.headerIconBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
            onPress={handleStartNewChat}
            activeOpacity={0.8}
            accessibilityLabel="New Chat"
          >
            <Plus size={18} color="#ffffff" />
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        ref={flatListRef}
        data={chat}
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
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={{ color: colors.textSecondary, fontSize: 13.5, fontWeight: '600' }}>
                  Lecta AI is analyzing...
                </Text>
              </View>
            )}

            {chat.length <= 2 && !loading && (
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
        onPickDoc={handlePickDocument}
        colors={colors}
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
            icon: <Trash2 size={19} color="#ef4444" />,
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
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '800',
    flexShrink: 1,
  },
  sparkleTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  sparkleTagText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#1e40af',
  },
  headerSubtitle: {
    fontSize: 11,
    color: '#10b981',
    fontWeight: '600',
    marginTop: 1,
  },
  chatArea: {
    flex: 1,
  },
  chatContent: {
    paddingHorizontal: 16,
    paddingVertical: 16,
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
