import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
} from 'react-native';
import {
  GraduationCap,
  KeyRound,
  CheckCircle2,
  Sparkles,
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

  const [codeInput, setCodeInput] = useState('');
  const [matchedCohort, setMatchedCohort] = useState<CohortInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successState, setSuccessState] = useState(false);

  const handleCodeChange = async (val: string) => {
    const normalized = val.toUpperCase().replace(/\s+/g, '-');
    setCodeInput(normalized);
    setErrorMsg(null);

    if (normalized.length >= 3) {
      const res = await validateCohortAccessCode(normalized);
      if (res.valid && res.cohort) {
        setMatchedCohort(res.cohort);
      } else {
        setMatchedCohort(null);
      }
    } else {
      setMatchedCohort(null);
    }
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

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={allowCancel ? onClose : undefined}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.modalOverlay}
      >
        <View
          style={[
            styles.card,
            {
              backgroundColor: isDarkMode ? '#18181b' : '#ffffff',
              borderColor: isDarkMode ? '#27272a' : '#e2e8f0',
            },
          ]}
        >
          {allowCancel && (
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <X size={20} color={isDarkMode ? '#94a3b8' : '#64748b'} />
            </TouchableOpacity>
          )}

          {/* Header */}
          <View style={styles.header}>
            <View
              style={[
                styles.iconWrap,
                {
                  backgroundColor: isDarkMode ? '#1e3a8a35' : '#eff6ff',
                  borderColor: isDarkMode ? '#3b82f660' : '#bfdbfe',
                },
              ]}
            >
              <GraduationCap size={32} color={colors.primary} />
            </View>

            <Text style={[styles.title, { color: isDarkMode ? '#ffffff' : '#0f172a' }]}>
              Class Access Code
            </Text>
            <Text style={[styles.subtitle, { color: isDarkMode ? '#94a3b8' : '#64748b' }]}>
              Enter the access code provided by your Course Rep or Department Administrator to access your classroom.
            </Text>
          </View>

          {/* Error Banner */}
          {errorMsg && (
            <View
              style={[
                styles.errorBanner,
                {
                  backgroundColor: isDarkMode ? '#450a0a' : '#fef2f2',
                  borderColor: isDarkMode ? '#7f1d1d' : '#fecaca',
                },
              ]}
            >
              <AlertCircle size={16} color={isDarkMode ? '#fca5a5' : '#dc2626'} style={{ marginRight: 6 }} />
              <Text style={[styles.errorText, { color: isDarkMode ? '#fca5a5' : '#dc2626' }]}>{errorMsg}</Text>
            </View>
          )}

          {/* Success State */}
          {successState ? (
            <View style={styles.successWrap}>
              <View
                style={[
                  styles.iconWrap,
                  {
                    backgroundColor: isDarkMode ? '#14532d45' : '#f0fdf4',
                    borderColor: isDarkMode ? '#16a34a' : '#bbf7d0',
                  },
                ]}
              >
                <CheckCircle2 size={36} color="#16a34a" />
              </View>
              <Text style={[styles.successTitle, { color: isDarkMode ? '#4ade80' : '#16a34a' }]}>
                Access Granted!
              </Text>
              <Text style={[styles.successSub, { color: isDarkMode ? '#94a3b8' : '#64748b' }]}>
                Joined {matchedCohort?.programmeName || 'Classroom'} ({matchedCohort?.yearLevel || 'Active'}). Syncing timetable...
              </Text>
              <ActivityIndicator size="small" color="#16a34a" style={{ marginTop: 14 }} />
            </View>
          ) : (
            <>
              {/* Code Input */}
              <View
                style={[
                  styles.inputRow,
                  {
                    backgroundColor: isDarkMode ? '#171717' : '#f8faff',
                    borderColor: matchedCohort ? '#10b981' : isDarkMode ? '#27272a' : '#dde5f0',
                  },
                ]}
              >
                <KeyRound size={18} color={matchedCohort ? '#10b981' : (isDarkMode ? '#94a3b8' : '#64748b')} />
                <TextInput
                  style={[
                    styles.input,
                    {
                      color: isDarkMode ? '#ffffff' : '#0f172a',
                    },
                  ]}
                  placeholder="e.g. LAW-300 or ENG-200"
                  placeholderTextColor={isDarkMode ? '#737373' : '#94a3b8'}
                  keyboardAppearance={isDarkMode ? 'dark' : 'light'}
                  value={codeInput}
                  onChangeText={handleCodeChange}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
                {matchedCohort && <CheckCircle2 size={18} color="#10b981" />}
              </View>

              {/* Matched Cohort Preview Badge */}
              {matchedCohort && (
                <View
                  style={[
                    styles.previewBadge,
                    { backgroundColor: isDarkMode ? '#064e3b35' : '#ecfdf5', borderColor: '#10b98140' },
                  ]}
                >
                  <Sparkles size={14} color="#10b981" />
                  <Text style={{ color: isDarkMode ? '#6ee7b7' : '#047857', fontSize: 12, fontWeight: '700', marginLeft: 6 }}>
                    {matchedCohort.programmeName} • {matchedCohort.yearLevel}
                  </Text>
                </View>
              )}

              {/* Quick Sample Programme Chips */}
              <Text
                style={[
                  styles.chipsLabel,
                  { color: isDarkMode ? '#a1a1aa' : '#64748b' },
                ]}
              >
                SAMPLE PROGRAMME CODES:
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 38, marginBottom: 16 }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {['LAW-300', 'ENG-200', 'MED-400', 'CS-300', 'NUR-200', 'LECTA-2026'].map((sampleCode) => (
                    <TouchableOpacity
                      key={sampleCode}
                      style={[
                        styles.sampleChip,
                        {
                          backgroundColor: codeInput === sampleCode ? colors.primary : (isDarkMode ? '#27272a' : '#f1f5f9'),
                          borderColor: codeInput === sampleCode ? colors.primary : (isDarkMode ? '#3f3f46' : '#e2e8f0'),
                        },
                      ]}
                      onPress={() => handleCodeChange(sampleCode)}
                    >
                      <Text
                        style={[
                          styles.sampleChipText,
                          { color: codeInput === sampleCode ? '#ffffff' : (isDarkMode ? '#e4e4e7' : '#475569') },
                        ]}
                      >
                        {sampleCode}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              {/* Submit Button */}
              <TouchableOpacity
                style={[
                  styles.submitBtn,
                  { backgroundColor: colors.primary },
                  loading && { opacity: 0.7 },
                ]}
                onPress={handleVerify}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={styles.submitBtnText}>Verify & Join Class</Text>
                )}
              </TouchableOpacity>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 8,
  },
  closeBtn: {
    position: 'absolute',
    top: 16,
    right: 16,
    zIndex: 10,
    padding: 6,
  },
  header: {
    alignItems: 'center',
    marginBottom: 16,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 52,
    marginBottom: 8,
  },
  input: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginLeft: 10,
  },
  previewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 10,
    alignSelf: 'flex-start',
  },
  chipsLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginTop: 4,
    marginBottom: 8,
  },
  sampleChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  sampleChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  submitBtn: {
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  submitBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  successWrap: {
    alignItems: 'center',
    marginVertical: 14,
  },
  successTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginTop: 8,
  },
  successSub: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
  },
});
