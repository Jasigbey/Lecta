import React, { useEffect, useRef } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { ChevronUp, ChevronDown, X, Search } from 'lucide-react-native';

interface ChatSearchBarProps {
  query: string;
  onChangeQuery: (q: string) => void;
  /** 1-based position of the current hit, 0 when none */
  position: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  colors: any;
  isDarkMode: boolean;
  top: number;
}

/** In-conversation search: type, then step through matches (newest first). */
export function ChatSearchBar({
  query,
  onChangeQuery,
  position,
  total,
  onPrev,
  onNext,
  onClose,
  colors,
  isDarkMode,
  top,
}: ChatSearchBarProps) {
  const ref = useRef<React.ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    const t = setTimeout(() => ref.current?.focus(), 80);
    return () => clearTimeout(t);
  }, []);

  const bg = isDarkMode ? 'rgba(44,44,46,0.96)' : 'rgba(255,255,255,0.96)';
  return (
    <View
      style={[styles.wrap, { top, backgroundColor: bg, borderColor: isDarkMode ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.08)' }]}
    >
      <Search size={16} color={colors.textMuted} />
      <TextInput
        ref={ref}
        style={[styles.input, { color: colors.text }]}
        placeholder="Search in chat"
        placeholderTextColor={colors.textMuted}
        value={query}
        onChangeText={onChangeQuery}
        returnKeyType="search"
        onSubmitEditing={onNext}
        autoCorrect={false}
        accessibilityLabel="Search in this chat"
      />
      <Text style={[styles.count, { color: colors.textSecondary }]}>
        {query.trim() ? (total > 0 ? `${position} of ${total}` : 'No results') : ''}
      </Text>
      <Pressable accessibilityLabel="Previous match" onPress={onPrev} disabled={total === 0} hitSlop={8} style={styles.btn}>
        <ChevronUp size={20} color={total ? colors.text : colors.textMuted} />
      </Pressable>
      <Pressable accessibilityLabel="Next match" onPress={onNext} disabled={total === 0} hitSlop={8} style={styles.btn}>
        <ChevronDown size={20} color={total ? colors.text : colors.textMuted} />
      </Pressable>
      <Pressable accessibilityLabel="Close search" onPress={onClose} hitSlop={8} style={styles.btn}>
        <X size={19} color={colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 25,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
  },
  input: { flex: 1, fontSize: 15, paddingVertical: 0 },
  count: { fontSize: 12, fontWeight: '600' },
  btn: { padding: 2 },
});
