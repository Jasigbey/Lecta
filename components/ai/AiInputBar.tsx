import React, { forwardRef } from 'react';
import {
  View,
  TextInput,
  TouchableOpacity,
  Text,
  Image,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Plus, ArrowUp, X, FileText } from 'lucide-react-native';
import { useTheme, softCardStyle } from '../../context/ThemeContext';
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
    const { isDarkMode } = useTheme();
    const softCard = softCardStyle(colors, isDarkMode);
    const canSend = (message.trim().length > 0 || !!pendingAttachment) && !loading;

    return (
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 10 : 0}
      >
        {pendingAttachment && (
          <View style={[styles.pendingPreview, softCard]}>
            <View style={styles.pendingInfo}>
              {pendingAttachment.type === 'image' ? (
                <Image source={{ uri: pendingAttachment.uri }} style={styles.pendingThumb} />
              ) : (
                <View style={[styles.pendingDocIconBg, { backgroundColor: colors.lavender }]}>
                  <FileText size={18} color={colors.lavenderText} />
                </View>
              )}
              <Text style={[styles.pendingFileName, { color: colors.text }]} numberOfLines={1}>
                {pendingAttachment.name}
              </Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Remove attachment"
              onPress={onRemoveAttachment}
              style={[styles.pendingCloseBtn, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.08)' : '#f1f1f4' }]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <X size={14} color={colors.textMuted} strokeWidth={2.4} />
            </TouchableOpacity>
          </View>
        )}

        {/* Floating pill: + · message · send */}
        <View style={[styles.pill, softCard]}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Attach"
            style={styles.plusBtn}
            onPress={(e) => onOpenAttach(getAnchorFromEvent(e))}
            disabled={loading}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Plus size={24} color={colors.text} strokeWidth={1.9} />
          </TouchableOpacity>

          <TextInput
            ref={ref}
            style={[styles.textInput, { color: colors.text }]}
            placeholder="Message"
            placeholderTextColor={colors.textMuted}
            value={message}
            onChangeText={onChangeMessage}
            multiline
            maxLength={1000}
            editable={!loading}
            keyboardAppearance={isDarkMode ? 'dark' : 'light'}
          />

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Send"
            onPress={onSend}
            style={[styles.sendBtn, { backgroundColor: colors.primary, opacity: canSend ? 1 : 0.25 }]}
            disabled={!canSend}
            activeOpacity={0.8}
          >
            <ArrowUp size={19} color={colors.onPrimary} strokeWidth={2.6} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    );
  }
);

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 6,
    marginBottom: 10,
    minHeight: 58,
    borderRadius: 29,
    paddingLeft: 14,
    paddingRight: 7,
    paddingVertical: 7,
    gap: 6,
  },
  plusBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textInput: {
    flex: 1,
    fontSize: 17,
    paddingTop: 8,
    paddingBottom: 8,
    maxHeight: 120,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 20,
  },
  pendingInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  pendingThumb: {
    width: 38,
    height: 38,
    borderRadius: 10,
  },
  pendingDocIconBg: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingFileName: {
    fontSize: 14,
    fontWeight: '500',
    flex: 1,
  },
  pendingCloseBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
