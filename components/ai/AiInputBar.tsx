import React, { forwardRef } from 'react';
import {
  View,
  TextInput,
  TouchableOpacity,
  Text,
  Image,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Paperclip, Send, X, FileText } from 'lucide-react-native';
import { ChatAttachment } from '../../types/ai';
import { PopoverAnchor, getAnchorFromEvent } from '../common/GlassActionModal';

interface AiInputBarProps {
  message: string;
  onChangeMessage: (text: string) => void;
  onSend: () => void;
  loading: boolean;
  onOpenAttach: (anchor?: PopoverAnchor | null) => void;
  pendingAttachment: ChatAttachment | null;
  onRemoveAttachment: () => void;
  colors: any;
}

export const AiInputBar = forwardRef<any, AiInputBarProps>(
  (
    {
      message,
      onChangeMessage,
      onSend,
      loading,
      onOpenAttach,
      pendingAttachment,
      onRemoveAttachment,
      colors,
    },
    ref
  ) => {
    const canSend = (message.trim().length > 0 || !!pendingAttachment) && !loading;

    return (
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 10 : 0}
      >
        {pendingAttachment && (
          <View
            style={[
              styles.pendingPreview,
              { backgroundColor: colors.card, borderColor: colors.cardBorder },
            ]}
          >
            <View style={styles.pendingInfo}>
              {pendingAttachment.type === 'image' ? (
                <Image
                  source={{ uri: pendingAttachment.uri }}
                  style={styles.pendingThumb}
                />
              ) : (
                <View style={[styles.pendingDocIconBg, { backgroundColor: '#eff6ff' }]}>
                  <FileText size={18} color={colors.primary} />
                </View>
              )}
              <Text
                style={[styles.pendingFileName, { color: colors.text }]}
                numberOfLines={1}
              >
                {pendingAttachment.name}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onRemoveAttachment}
              style={styles.pendingCloseBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <X size={16} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        )}

        <View
          style={[
            styles.inputArea,
            {
              backgroundColor: colors.background,
              borderTopColor: colors.cardBorder,
            },
          ]}
        >
          <TouchableOpacity
            style={styles.attachBtn}
            onPress={(e) => onOpenAttach(getAnchorFromEvent(e))}
            disabled={loading}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <Paperclip size={22} color={colors.textMuted} />
          </TouchableOpacity>

          <TextInput
            ref={ref}
            style={[
              styles.textInput,
              { backgroundColor: colors.inputBg, color: colors.text },
            ]}
            placeholder="Ask AI or attach study notes/photos..."
            placeholderTextColor={colors.textMuted}
            value={message}
            onChangeText={onChangeMessage}
            multiline
            maxLength={1000}
            editable={!loading}
          />

          <TouchableOpacity
            onPress={onSend}
            style={[
              styles.sendBtn,
              canSend
                ? [
                    styles.sendBtnActive,
                    {
                      backgroundColor: colors.primary,
                      shadowColor: colors.primary,
                    },
                  ]
                : [styles.sendBtnDisabled, { backgroundColor: colors.inputBg }],
            ]}
            disabled={!canSend}
            activeOpacity={0.8}
          >
            <Send
              size={19}
              color={canSend ? '#ffffff' : colors.textMuted}
            />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    );
  }
);

const styles = StyleSheet.create({
  inputArea: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    gap: 10,
  },
  attachBtn: {
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textInput: {
    flex: 1,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14.5,
    maxHeight: 100,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnActive: {
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 3,
  },
  sendBtnDisabled: {
    opacity: 0.6,
  },
  pendingPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  pendingInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  pendingThumb: {
    width: 36,
    height: 36,
    borderRadius: 8,
  },
  pendingDocIconBg: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingFileName: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  pendingCloseBtn: {
    padding: 6,
  },
});
