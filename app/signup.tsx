import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { AlertCircle, ArrowLeft, Check, CheckCircle2, Eye, EyeOff } from 'lucide-react-native';
import Reanimated, {
  FadeIn,
  ReduceMotion,
  SlideInLeft,
  SlideInRight,
  SlideOutLeft,
  SlideOutRight,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import { EMAIL_CODE_LENGTH, markTermsAccepted } from '../lib/first-run';
import { Logo3D } from '../components/common/Logo3D';
import { OtpCodeTiles } from '../components/common/OtpCodeTiles';
import { LogoSpinner } from '../components/common/LogoSpinner';

/**
 * Sign-up as a calm, one-question-per-screen flow:
 * email → name → password → student ID → group → a few things to know →
 * setting up → done. Registration logic matches the previous sign-up form.
 */

type Step = 'email' | 'name' | 'password' | 'student' | 'group' | 'terms' | 'creating' | 'verify' | 'done';
const RESEND_SECONDS = 30;
const INPUT_STEPS: Step[] = ['email', 'name', 'password', 'student', 'group', 'terms'];
const GROUPS = ['Group 1', 'Group 2'] as const;

const isEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim());

export default function SignUpScreen() {
  const { colors, isDarkMode } = useTheme();
  const [step, setStep] = useState<Step>('email');
  const [dir, setDir] = useState<1 | -1>(1);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [phone, setPhone] = useState('');
  const [group, setGroup] = useState<(typeof GROUPS)[number]>('Group 1');
  const [error, setError] = useState<string | null>(null);

  // Email verification (active when "Confirm email" is on in Supabase)
  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const lastSubmitted = useRef('');
  const [focused, setFocused] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => () => {
    mounted.current = false;
  }, []);

  const fieldBg = isDarkMode ? 'rgba(255,255,255,0.07)' : '#ebebf0';
  const fieldFocusBg = isDarkMode ? 'rgba(255,255,255,0.11)' : '#e1e1e8';

  // Thin progress bar across the input steps.
  const stepIndex = INPUT_STEPS.indexOf(step);
  const progress = useSharedValue(0);
  useEffect(() => {
    const p = step === 'creating' || step === 'done' ? 1 : (stepIndex + 1) / INPUT_STEPS.length;
    progress.value = withTiming(p, { duration: 320 });
  }, [step, stepIndex, progress]);
  const progressStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  const go = (next: Step, direction: 1 | -1 = 1) => {
    setError(null);
    setDir(direction);
    setStep(next);
    Haptics.selectionAsync().catch(() => {});
  };

  const back = () => {
    if (stepIndex <= 0) {
      router.back();
      return;
    }
    go(INPUT_STEPS[stepIndex - 1], -1);
  };

  const canContinue =
    step === 'email'
      ? isEmail(email)
      : step === 'name'
        ? fullName.trim().length >= 2
        : step === 'password'
          ? password.length >= 6
          : step === 'student'
            ? studentId.trim().length >= 3
            : true;

  const next = () => {
    if (!canContinue) return;
    const i = INPUT_STEPS.indexOf(step);
    if (step === 'terms') {
      createAccount();
      return;
    }
    go(INPUT_STEPS[i + 1]);
  };

  const createAccount = async () => {
    go('creating');
    const started = Date.now();
    try {
      const { data, error: err } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            student_id: studentId.trim(),
            phone_number: phone.trim() || null,
            role: 'student',
            group,
          },
        },
      });
      // Let the "setting up" moment breathe a little.
      await new Promise((r) => setTimeout(r, Math.max(0, 1400 - (Date.now() - started))));
      if (!mounted.current) return;

      if (err) {
        const exists = /already/i.test(err.message);
        setDir(-1);
        setStep(exists ? 'email' : 'terms');
        setError(err.message);
        return;
      }
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setDir(-1);
        setStep('email');
        setError('An account with this email already exists. Try signing in instead.');
        return;
      }
      await markTermsAccepted();

      // No session means Supabase is waiting for the emailed code.
      if (!data?.session) {
        setCode('');
        setCodeError(null);
        lastSubmitted.current = '';
        setResendIn(RESEND_SECONDS);
        setDir(1);
        setStep('verify');
        return;
      }

      // Email confirmation is off: same as before, users sign in explicitly.
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {}
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setDir(1);
      setStep('done');
    } catch (e: any) {
      if (!mounted.current) return;
      setDir(-1);
      setStep('terms');
      setError(e?.message || 'Unable to connect right now. Check your connection and try again.');
    }
  };

  const goToSignIn = () => router.replace({ pathname: '/login', params: { email: email.trim() } });

  // ── Email code verification ──────────────────────────────────────────
  const verifyCode = async (token: string) => {
    if (verifying || token.length !== EMAIL_CODE_LENGTH) return;
    lastSubmitted.current = token;
    setVerifying(true);
    setCodeError(null);
    try {
      const { error: err } = await supabase.auth.verifyOtp({ email: email.trim(), token, type: 'signup' });
      if (!mounted.current) return;
      if (err) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setCodeError(
          /expired/i.test(err.message)
            ? 'That code has expired. Tap "Resend code" for a new one.'
            : "That code didn't match. Check the email and try again."
        );
        return;
      }
      // Verified. Keep the old behaviour: sign in explicitly next.
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {}
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setDir(1);
      setStep('done');
    } catch {
      if (mounted.current) setCodeError("Couldn't check the code. Check your connection and try again.");
    } finally {
      if (mounted.current) setVerifying(false);
    }
  };

  const resendCode = async () => {
    if (resendIn > 0) return;
    setCodeError(null);
    setCode('');
    lastSubmitted.current = '';
    const { error: err } = await supabase.auth.resend({ type: 'signup', email: email.trim() });
    if (!mounted.current) return;
    if (err) {
      setCodeError(/rate|seconds/i.test(err.message) ? 'Please wait a moment before asking for another code.' : err.message);
      return;
    }
    setResendIn(RESEND_SECONDS);
  };

  // Count down the resend timer while on the code screen.
  useEffect(() => {
    if (step !== 'verify' || resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [step, resendIn]);

  // Auto-submit once all six digits are in.
  useEffect(() => {
    if (step === 'verify' && code.length === EMAIL_CODE_LENGTH && code !== lastSubmitted.current) verifyCode(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, step]);

  // Arriving from sign-in with an unverified email: jump straight to the code.
  const { verifyEmail } = useLocalSearchParams<{ verifyEmail?: string }>();
  const startedFromParam = useRef(false);
  useEffect(() => {
    if (startedFromParam.current || typeof verifyEmail !== 'string' || !verifyEmail) return;
    startedFromParam.current = true;
    setEmail(verifyEmail);
    setStep('verify');
    supabase.auth.resend({ type: 'signup', email: verifyEmail }).catch(() => {});
    setResendIn(RESEND_SECONDS);
  }, [verifyEmail]);

  const entering = (dir === 1 ? SlideInRight : SlideInLeft).duration(280).reduceMotion(ReduceMotion.System);
  const exiting = (dir === 1 ? SlideOutLeft : SlideOutRight).duration(220).reduceMotion(ReduceMotion.System);

  const field = (props: React.ComponentProps<typeof TextInput> & { id: string; right?: React.ReactNode }) => {
    const { id, right, style, ...rest } = props;
    return (
      <View style={[styles.field, { backgroundColor: focused === id ? fieldFocusBg : fieldBg }]}>
        <TextInput
          {...rest}
          style={[styles.fieldInput, { color: colors.text }, style]}
          placeholderTextColor={colors.textMuted}
          keyboardAppearance={isDarkMode ? 'dark' : 'light'}
          onFocus={() => setFocused(id)}
          onBlur={() => setFocused((f) => (f === id ? null : f))}
          returnKeyType="next"
          onSubmitEditing={next}
        />
        {right}
      </View>
    );
  };

  const errorRow = error ? (
    <View style={styles.errorRow}>
      <AlertCircle size={15} color={colors.danger} />
      <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
    </View>
  ) : null;

  // ------------------------------------------------------------------ screens
  const renderStep = () => {
    switch (step) {
      case 'email':
        return (
          <>
            <Text style={[styles.title, { color: colors.text }]}>Welcome to Echo</Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              Your classes, notices and study tools in one calm place.
            </Text>
            {field({
              id: 'email',
              placeholder: 'Email address',
              value: email,
              onChangeText: (t) => {
                setEmail(t);
                setError(null);
              },
              keyboardType: 'email-address',
              autoCapitalize: 'none',
              autoCorrect: false,
              autoComplete: 'email',
              textContentType: 'emailAddress',
              autoFocus: true,
              right: isEmail(email) ? <CheckCircle2 size={18} color={colors.success} /> : null,
            })}
            {errorRow}
            <Text style={[styles.fine, { color: colors.textMuted }]}>
              We'll use this to sign you in and send important class updates.
            </Text>
          </>
        );
      case 'name':
        return (
          <>
            <Text style={[styles.title, { color: colors.text }]}>What's your name?</Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>This is how classmates will see you.</Text>
            {field({
              id: 'name',
              placeholder: 'Full name',
              value: fullName,
              onChangeText: setFullName,
              autoCapitalize: 'words',
              autoComplete: 'name',
              textContentType: 'name',
              autoFocus: true,
            })}
          </>
        );
      case 'password':
        return (
          <>
            <Text style={[styles.title, { color: colors.text }]}>Create a password</Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>Use something you don't use anywhere else.</Text>
            {field({
              id: 'password',
              placeholder: 'Password',
              value: password,
              onChangeText: setPassword,
              secureTextEntry: !showPassword,
              autoCapitalize: 'none',
              autoComplete: 'new-password',
              textContentType: 'newPassword',
              autoFocus: true,
              right: (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  onPress={() => setShowPassword((v) => !v)}
                  hitSlop={10}
                >
                  {showPassword ? <EyeOff size={19} color={colors.textMuted} /> : <Eye size={19} color={colors.textMuted} />}
                </TouchableOpacity>
              ),
            })}
            <View style={styles.checkRow}>
              {password.length >= 6 ? (
                <CheckCircle2 size={16} color={colors.success} />
              ) : (
                <View style={[styles.checkDot, { borderColor: colors.textMuted }]} />
              )}
              <Text style={[styles.checkText, { color: password.length >= 6 ? colors.text : colors.textMuted }]}>
                At least 6 characters
              </Text>
            </View>
          </>
        );
      case 'student':
        return (
          <>
            <Text style={[styles.title, { color: colors.text }]}>Your student ID</Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>It helps your Course Rep recognise you.</Text>
            {field({
              id: 'student',
              placeholder: 'e.g. 2026/LAW/089',
              value: studentId,
              onChangeText: setStudentId,
              autoCapitalize: 'characters',
              autoCorrect: false,
              autoFocus: true,
            })}
            <Text style={[styles.optionalLabel, { color: colors.textMuted }]}>Phone number (optional)</Text>
            {field({
              id: 'phone',
              placeholder: '+233 55 533 1234',
              value: phone,
              onChangeText: setPhone,
              keyboardType: 'phone-pad',
              autoComplete: 'tel',
              textContentType: 'telephoneNumber',
              style: undefined,
            })}
          </>
        );
      case 'group':
        return (
          <>
            <Text style={[styles.title, { color: colors.text }]}>Which group are you in?</Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>You can ask your Course Rep if you're not sure.</Text>
            <View style={styles.groupCol}>
              {GROUPS.map((g) => {
                const active = group === g;
                return (
                  <Pressable
                    key={g}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      setGroup(g);
                      Haptics.selectionAsync().catch(() => {});
                    }}
                    style={[
                      styles.groupOption,
                      { backgroundColor: active ? colors.lavender : fieldBg, borderColor: active ? colors.lavenderText : 'transparent' },
                    ]}
                  >
                    <Text style={[styles.groupText, { color: active ? colors.lavenderText : colors.text }]}>{g}</Text>
                    {active ? (
                      <View style={[styles.radioOn, { backgroundColor: colors.lavenderText }]}>
                        <Check size={13} color="#ffffff" strokeWidth={3} />
                      </View>
                    ) : (
                      <View style={[styles.radioOff, { borderColor: colors.textMuted }]} />
                    )}
                  </Pressable>
                );
              })}
            </View>
          </>
        );
      case 'terms':
        return (
          <>
            <Text style={[styles.title, { color: colors.text }]}>A few things to know</Text>
            <View style={styles.points}>
              {[
                {
                  img: require('../assets/emoji/megaphone.png'),
                  h: 'Your class, in one place',
                  p: 'Notices from your Course Rep, class chats and shared materials, all together.',
                },
                {
                  img: require('../assets/emoji/gradcap.png'),
                  h: 'Your data stays with your class',
                  p: 'Only classmates and Course Reps see what you share. We never sell your data or show ads.',
                },
                {
                  img: require('../assets/emoji/sparkles.png'),
                  h: 'The AI tutor is a study aid',
                  p: 'It can be wrong sometimes, so double-check anything important with your lecturer.',
                },
              ].map((pt) => (
                <View key={pt.h} style={styles.point}>
                  <Image source={pt.img} style={styles.pointEmoji} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.pointTitle, { color: colors.text }]}>{pt.h}</Text>
                    <Text style={[styles.pointBody, { color: colors.textMuted }]}>{pt.p}</Text>
                  </View>
                </View>
              ))}
            </View>
            {errorRow}
            <Text style={[styles.fine, { color: colors.textMuted, marginTop: 26 }]}>
              By tapping Create account, you agree to our{' '}
              <Text
                style={[styles.link, { color: colors.text }]}
                onPress={() => router.push({ pathname: '/legal', params: { doc: 'terms' } })}
              >
                Terms of service
              </Text>{' '}
              and{' '}
              <Text
                style={[styles.link, { color: colors.text }]}
                onPress={() => router.push({ pathname: '/legal', params: { doc: 'privacy' } })}
              >
                Privacy policy
              </Text>
              .
            </Text>
          </>
        );
      default:
        return null;
    }
  };

  // ------------------------------------------------------- full-screen states
  if (step === 'verify') {
    const mm = String(Math.floor(resendIn / 60)).padStart(2, '0');
    const ss = String(resendIn % 60).padStart(2, '0');
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
        <StatusBar barStyle={colors.statusBar} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <View style={styles.topBar}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Use a different email"
              onPress={() => go('email', -1)}
              hitSlop={12}
              style={styles.backBtn}
            >
              <ArrowLeft size={24} color={colors.text} strokeWidth={2} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <Reanimated.View entering={entering}>
              <View style={styles.logoRow}>
                <Logo3D size={52} animated={false} shadow={false} />
              </View>
              <Text style={[styles.title, { color: colors.text }]}>Enter your code</Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                To confirm your account, enter the {EMAIL_CODE_LENGTH}-digit code we sent to{' '}
                <Text style={{ color: colors.text, fontWeight: '600' }}>{email.trim()}</Text>. Check your spam folder if
                it isn't there.
              </Text>

              <OtpCodeTiles
                value={code}
                onChangeText={(d) => {
                  setCode(d);
                  if (codeError) setCodeError(null);
                  if (d.length < EMAIL_CODE_LENGTH) lastSubmitted.current = '';
                }}
                length={EMAIL_CODE_LENGTH}
                isDark={isDarkMode}
                hasError={!!codeError}
                disabled={verifying}
                accentColor={colors.blue}
              />

              {codeError ? (
                <View style={[styles.errorRow, { marginTop: 0, marginBottom: 12 }]}>
                  <AlertCircle size={15} color={colors.danger} />
                  <Text style={[styles.errorText, { color: colors.danger }]}>{codeError}</Text>
                </View>
              ) : null}

              <View style={styles.center}>
                {verifying ? (
                  <View style={styles.checkRow}>
                    <LogoSpinner size={18} />
                    <Text style={[styles.checkText, { color: colors.text }]}>Checking…</Text>
                  </View>
                ) : resendIn > 0 ? (
                  <Text style={[styles.checkText, { color: colors.textMuted }]}>Resend code in {mm}:{ss}</Text>
                ) : (
                  <TouchableOpacity accessibilityRole="button" onPress={resendCode} hitSlop={10}>
                    <Text style={[styles.checkText, { color: colors.text, fontWeight: '600', textDecorationLine: 'underline' }]}>
                      Resend code
                    </Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity accessibilityRole="button" onPress={() => go('email', -1)} style={{ marginTop: 16 }} hitSlop={10}>
                  <Text style={[styles.checkText, { color: colors.blue }]}>Wrong email? Change it</Text>
                </TouchableOpacity>
              </View>
            </Reanimated.View>
          </ScrollView>
          <View style={styles.footer}>
            <TouchableOpacity
              accessibilityRole="button"
              disabled={code.length !== EMAIL_CODE_LENGTH || verifying}
              onPress={() => verifyCode(code)}
              activeOpacity={0.86}
              style={[styles.primary, { backgroundColor: colors.primary, opacity: code.length === EMAIL_CODE_LENGTH && !verifying ? 1 : 0.35 }]}
            >
              <Text style={[styles.primaryText, { color: colors.onPrimary }]}>Confirm</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  if (step === 'creating') {
    return (
      <SafeAreaView style={[styles.root, styles.center, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
        <StatusBar barStyle={colors.statusBar} />
        <Reanimated.View entering={FadeIn.duration(260)} style={styles.center}>
          <Logo3D size={88} />
          <Text style={[styles.stateTitle, { color: colors.text }]}>Setting up your account</Text>
          <Text style={[styles.stateSub, { color: colors.textMuted }]}>This only takes a moment</Text>
        </Reanimated.View>
      </SafeAreaView>
    );
  }

  if (step === 'done') {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
        <StatusBar barStyle={colors.statusBar} />
        <View style={[styles.center, { flex: 1, paddingHorizontal: 30 }]}>
          <Reanimated.Image
            entering={ZoomIn.springify().damping(13).reduceMotion(ReduceMotion.System)}
            source={require('../assets/emoji/party.png')}
            style={styles.party}
          />
          <Text style={[styles.stateTitle, { color: colors.text }]}>You're all set{fullName ? `, ${fullName.trim().split(' ')[0]}` : ''}!</Text>
          <Text style={[styles.stateSub, { color: colors.textMuted, textAlign: 'center' }]}>
            Sign in with {email.trim()} to join your class and get started.
          </Text>
        </View>
        <View style={styles.footer}>
          <TouchableOpacity accessibilityRole="button" style={[styles.primary, { backgroundColor: colors.primary }]} onPress={goToSignIn} activeOpacity={0.86}>
            <Text style={[styles.primaryText, { color: colors.onPrimary }]}>Sign in</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        {/* Top bar: back · progress */}
        <View style={styles.topBar}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={back} hitSlop={12} style={styles.backBtn}>
            <ArrowLeft size={24} color={colors.text} strokeWidth={2} />
          </TouchableOpacity>
          <View style={[styles.track, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.1)' : '#e6e6ec' }]}>
            <Reanimated.View style={[styles.fill, { backgroundColor: colors.text }, progressStyle]} />
          </View>
          <View style={styles.backBtn} />
        </View>

        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.logoRow}>
            <Logo3D size={52} animated={false} shadow={false} />
          </View>
          <Reanimated.View key={step} entering={entering} exiting={exiting}>
            {renderStep()}
          </Reanimated.View>
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={!canContinue}
            onPress={next}
            activeOpacity={0.86}
            style={[styles.primary, { backgroundColor: colors.primary, opacity: canContinue ? 1 : 0.35 }]}
          >
            <Text style={[styles.primaryText, { color: colors.onPrimary }]}>
              {step === 'terms' ? 'Create account' : 'Continue'}
            </Text>
          </TouchableOpacity>
          {step === 'email' && (
            <TouchableOpacity accessibilityRole="button" onPress={() => router.replace('/login')} style={styles.secondary}>
              <Text style={[styles.secondaryText, { color: colors.textSecondary }]}>I already have an account</Text>
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, height: 52 },
  backBtn: { width: 32, justifyContent: 'center' },
  track: { flex: 1, height: 5, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  scroll: { flexGrow: 1, paddingHorizontal: 26, paddingTop: 18, paddingBottom: 24 },
  logoRow: { alignItems: 'center', marginBottom: 22 },
  title: { fontSize: 30, fontWeight: '700', letterSpacing: -0.7, textAlign: 'center' },
  subtitle: { fontSize: 15.5, lineHeight: 22, textAlign: 'center', marginTop: 8 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 58,
    borderRadius: 14,
    paddingHorizontal: 16,
    marginTop: 26,
  },
  fieldInput: { flex: 1, height: '100%', fontSize: 17 },
  fine: { fontSize: 13.5, lineHeight: 20, marginTop: 14, textAlign: 'center' },
  link: { fontWeight: '600', textDecorationLine: 'underline' },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, justifyContent: 'center' },
  errorText: { fontSize: 14, fontWeight: '500', flexShrink: 1 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
  checkDot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5 },
  checkText: { fontSize: 14.5 },
  optionalLabel: { fontSize: 13.5, fontWeight: '500', marginTop: 22, marginBottom: -16 },
  groupCol: { gap: 12, marginTop: 26 },
  groupOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 62,
    borderRadius: 16,
    paddingHorizontal: 18,
    borderWidth: 2,
  },
  groupText: { fontSize: 17, fontWeight: '600' },
  radioOn: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  radioOff: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5 },
  points: { gap: 22, marginTop: 28 },
  point: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  pointEmoji: { width: 38, height: 38 },
  pointTitle: { fontSize: 16.5, fontWeight: '600' },
  pointBody: { fontSize: 14.5, lineHeight: 20, marginTop: 3 },
  footer: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 10 },
  primary: { height: 56, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 17, fontWeight: '600' },
  secondary: { alignSelf: 'center', paddingVertical: 14 },
  secondaryText: { fontSize: 15.5, fontWeight: '500' },
  stateTitle: { fontSize: 24, fontWeight: '700', letterSpacing: -0.4, marginTop: 24, textAlign: 'center' },
  stateSub: { fontSize: 15.5, lineHeight: 22, marginTop: 8 },
  party: { width: 120, height: 120 },
});
