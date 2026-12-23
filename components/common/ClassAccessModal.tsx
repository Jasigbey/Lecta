import React, { useState } from 'react';
import { PopModal, PopCard } from './PopModal';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
} from 'react-native';
import { LogoSpinner } from './LogoSpinner';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  GraduationCap,
  CheckCircle2,
  AlertCircle,
  X,
} from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { validateCohortAccessCode, applyCohortAccessCode, CohortInfo } from '../../lib/access-codes';
import { supabase } from '../../lib/supabase';

interface ClassAccessModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: (cohort: CohortInfo) => void;
  userId?: string;
  allowCancel?: boolean;
}

export function ClassAccessModal({
  visible,
  onClose,
  onSuccess,
  userId,
  allowCancel = true,
}: ClassAccessModalProps) {
  const { colors, isDarkMode } = useTheme();
  const insets = useSafeAreaInsets();

  const [codeInput, setCodeInput] = useState('');
  const [matchedCohort, setMatchedCohort] = useState<CohortInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successState, setSuccessState] = useState(false);

  const handleCodeChange = (val: string) => {
    const normalized = val.toUpperCase().replace(/\s+/g, '-');
    setCodeInput(normalized);
    setErrorMsg(null);

    // Codes are validated server-side on submit only (no per-keystroke lookups: prevents code enumeration).
    setMatchedCohort(null);
  };

  const handleVerify = async () => {
    if (!codeInput.trim()) {
      setErrorMsg('Please enter your class access code.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    const res = await validateCohortAccessCode(codeInput);
    if (!res.valid || !res.cohort) {
      setLoading(false);
      setErrorMsg(res.error || 'Invalid or expired code. Contact your Course Rep or Department Administrator.');
      return;
    }

    setMatchedCohort(res.cohort);

    let targetId = userId;
    if (!targetId) {
      const { data: userRes } = await supabase.auth.getUser();
      targetId = userRes?.user?.id;
    }

    if (targetId) {
      const applyRes = await applyCohortAccessCode(targetId, res.cohort);
      if (!applyRes.success) {
        setLoading(false);
        setErrorMsg(applyRes.error || 'Failed to apply cohort code to profile.');
        return;
      }
    }

    setSuccessState(true);
    setLoading(false);

    setTimeout(() => {
      setSuccessState(false);
      setCodeInput('');
      setMatchedCohort(null);
      if (res.cohort) {
        onSuccess(res.cohort);
      }
      onClose();
    }, 1600);
  };

  const fieldBg = isDarkMode ? 'rgba(255,255,255,0.07)' : '#ebebf0';

  return (
    <PopModal visible={visible} statusBarTranslucent onRequestClose={allowCancel ? onClose : undefined}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.overlay}
      >
        {allowCancel && (
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Dismiss" />
        )}
        <PopCard
          style={[
            styles.sheet,
            { backgroundColor: colors.card, paddingBottom: Math.max(insets.bottom, 16) + 8 },
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.2)' : '#d9d9de' }]} />

          <View style={styles.topRow}>
            <View style={[styles.iconCircle, { backgroundColor: successState ? colors.mint : colors.lavender }]}>
              {successState ? (
                <CheckCircle2 size={26} color={colors.mintText} />
              ) : (
                <GraduationCap size={26} color={colors.lavenderText} />
              )}
            </View>
            {allowCancel && !successState && (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Close"
                onPress={onClose}
                style={[styles.closeBtn, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.08)' : '#f1f1f4' }]}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={16} color={colors.textMuted} strokeWidth={2.4} />
              </TouchableOpacity>
            )}
          </View>

          {successState ? (
            <>
              <Text style={[styles.title, { color: colors.text }]}>You're in</Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Joined {matchedCohort?.programmeName || 'your class'}
                {matchedCohort?.yearLevel ? ` (${matchedCohort.yearLevel})` : ''}. Syncing your timetable…
              </Text>
              <LogoSpinner size="small" color={colors.textMuted} style={{ marginTop: 18, alignSelf: 'flex-start' }} />
            </>
          ) : (
            <>
              <Text style={[styles.title, { color: colors.text }]}>Class code</Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Enter the code from your Course Rep or department to join your class.
              </Text>

              <View style={[styles.field, { backgroundColor: fieldBg }]}>
                <TextInput
                  style={[styles.input, { color: colors.text }]}
                  placeholder="e.g. LAW-300"
                  placeholderTextColor={colors.textMuted}
                  keyboardAppearance={isDarkMode ? 'dark' : 'light'}
                  value={codeInput}
                  onChangeText={handleCodeChange}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  returnKeyType="go"
                  onSubmitEditing={handleVerify}
                />
                {matchedCohort && <CheckCircle2 size={18} color={colors.success} />}
              </View>

              {errorMsg && (
                <View style={styles.errorRow}>
                  <AlertCircle size={15} color={colors.danger} />
                  <Text style={[styles.errorText, { color: colors.danger }]}>{errorMsg}</Text>
                </View>
              )}

              <Text style={[styles.hint, { color: colors.textMuted }]}>Sample codes</Text>
              <View style={styles.chipWrap}>
                {['LAW-300', 'ENG-200', 'MED-400', 'CS-300', 'NUR-200', 'LECTA-2026'].map((sampleCode) => {
                  const active = codeInput === sampleCode;
                  return (
                    <TouchableOpacity
                      accessibilityRole="button"
                      key={sampleCode}
                      style={[styles.chip, { backgroundColor: active ? colors.text : fieldBg }]}
                      onPress={() => handleCodeChange(sampleCode)}
                    >
                      <Text style={[styles.chipText, { color: active ? colors.card : colors.textSecondary }]}>
                        {sampleCode}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TouchableOpacity
                accessibilityRole="button"
                style={[styles.submitBtn, { backgroundColor: colors.primary }, loading && { opacity: 0.8 }]}
                onPress={handleVerify}
                disabled={loading}
                activeOpacity={0.86}
              >
                {loading ? (
                  <LogoSpinner color={colors.onPrimary} />
                ) : (
                  <Text style={[styles.submitBtnText, { color: colors.onPrimary }]}>Verify & join</Text>
                )}
              </TouchableOpacity>
            </>
          )}
        </PopCard>
      </KeyboardAvoidingView>
    </PopModal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 15, 25, 0.32)',
  },
  sheet: {
    width: '100%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 24,
    paddingTop: 10,
  },
  grabber: {
    alignSelf: 'center',
    width: 38,
    height: 5,
    borderRadius: 3,
    marginBottom: 14,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 18,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 23,
    marginTop: 8,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 56,
    borderRadius: 14,
    paddingHorizontal: 16,
    marginTop: 22,
    gap: 10,
  },
  input: {
    flex: 1,
    height: '100%',
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: 1,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
  },
  errorText: {
    fontSize: 14,
    fontWeight: '500',
    flexShrink: 1,
  },
  hint: {
    fontSize: 14,
    fontWeight: '500',
    marginTop: 22,
    marginBottom: 10,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  chipText: {
    fontSize: 14,
    fontWeight: '600',
  },
  submitBtn: {
    height: 56,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  submitBtnText: {
    fontSize: 17,
    fontWeight: '600',
  },
});
