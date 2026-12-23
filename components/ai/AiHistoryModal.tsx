import React from 'react';
import { PopModal, PopCard } from '../common/PopModal';
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
} from 'react-native';
import { Plus, MessageSquare, Trash2, X } from 'lucide-react-native';
import { ChatSession } from '../../types/ai';
import { PopoverAnchor, getAnchorFromEvent } from '../common/GlassActionModal';

import { PressableScale } from '../common/PressableScale';
interface AiHistoryModalProps {
  visible: boolean;
  onClose: () => void;
  sessions: ChatSession[];
  currentSessionId: string;
  onSelectSession: (session: ChatSession) => void;
  onDeleteSession: (sessionId: string, anchor?: PopoverAnchor | null) => void;
  onStartNewChat: () => void;
  colors: any;
  isDarkMode: boolean;
}

function formatDate(timestamp: number) {
  const date = new Date(timestamp);
  const now = new Date();
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === now.toDateString()) {
    return `Today at ${time}`;
  }
  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AiHistoryModal({
  visible,
  onClose,
  sessions,
  currentSessionId,
  onSelectSession,
  onDeleteSession,
  onStartNewChat,
  colors,
  isDarkMode,
}: AiHistoryModalProps) {
  return (
    <PopModal
      visible={visible}
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <TouchableOpacity accessibilityRole="button"
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        />
        <PopCard
          style={[
            styles.sheet,
            { backgroundColor: colors.card, borderColor: colors.cardBorder },
          ]}
        >
          <View style={styles.sheetHandle} />
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>Study Conversations</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <X size={20} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity accessibilityRole="button"
            style={styles.newChatBtn}
            onPress={onStartNewChat}
            activeOpacity={0.8}
          >
            <Plus size={18} color="#ffffff" />
            <Text style={styles.newChatBtnText}>New Study Session</Text>
          </TouchableOpacity>

          <FlatList
            data={sessions}
            keyExtractor={(item, index) => (item.id ? item.id : `session-${index}`)}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => {
              const isActive = item.id === currentSessionId;
              return (
                <PressableScale accessibilityRole="button"
                  style={[
                    styles.sessionItem,
                    {
                      backgroundColor: isActive
                        ? '#f4f4f5'
                        : isDarkMode
                        ? '#171717'
                        : '#f6f6f8',
                      borderColor: isActive ? colors.primary : colors.cardBorder,
                    },
                  ]}
                  onPress={() => onSelectSession(item)}
                  activeOpacity={0.7}
                >
                  <MessageSquare
                    size={18}
                    color={isActive ? colors.primary : colors.textMuted}
                    style={styles.sessionIcon}
                  />
                  <View style={styles.sessionContent}>
                    <Text
                      style={[
                        styles.sessionTitle,
                        {
                          color: isActive ? colors.primary : colors.text,
                          fontWeight: isActive ? '800' : '600',
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text style={[styles.sessionDate, { color: colors.textSecondary }]}>
                      {formatDate(item.updatedAt)} • {item.messages.length} messages
                    </Text>
                  </View>

                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Delete"
                    style={styles.deleteBtn}
                    onPress={(e) => onDeleteSession(item.id, getAnchorFromEvent(e))}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Trash2 size={16} color="#e0605a" />
                  </TouchableOpacity>
                </PressableScale>
              );
            }}
          />
        </PopCard>
      </View>
    </PopModal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    maxHeight: '75%',
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#d4d4dc',
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
  },
  newChatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#171717',
    paddingVertical: 12,
    borderRadius: 999,
    marginBottom: 14,
  },
  newChatBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  listContent: {
    paddingVertical: 4,
    paddingBottom: 28,
  },
  sessionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 8,
  },
  sessionIcon: {
    marginTop: 2,
  },
  sessionContent: {
    flex: 1,
    marginHorizontal: 10,
  },
  sessionTitle: {
    fontSize: 14,
  },
  sessionDate: {
    fontSize: 11,
    marginTop: 2,
  },
  deleteBtn: {
    padding: 6,
  },
});
