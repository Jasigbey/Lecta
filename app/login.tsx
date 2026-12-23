import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  KeyboardAvoidingView, Platform, ScrollView, StyleSheet,
  Animated, Modal, StatusBar, Alert, LayoutChangeEvent, AppState,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import * as Clipboard from 'expo-clipboard';
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  RadialGradient as SvgRadialGradient,
  Stop,
  Rect,
  Circle as SvgCircle,
} from 'react-native-svg';
import Reanimated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutUp,
  LinearTransition,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Mail, Lock, User, Phone, Eye, EyeOff,
  CheckCircle2,
  ArrowLeft, AlertCircle, ArrowRight,
  IdCard, Check,
} from 'lucide-react-native';
import { supabase } from '../lib/supabase';
import { safeStorage } from '../lib/storage';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Logo3D } from '../components/common/Logo3D';
import { EMAIL_CODE_LENGTH } from '../lib/first-run';
import { validateCohortAccessCode, applyCohortAccessCode, CohortInfo } from '../lib/access-codes';
import { ArcSpinner } from '../components/common/ArcSpinner';
import { VerifiedCheckAnimation } from '../components/common/VerifiedCheckAnimation';
import { OtpCodeTiles } from '../components/common/OtpCodeTiles';
import { toast } from '../lib/toast';
import { styles } from '../styles/login.styles';

type ApprovalState = 'idle' | 'pending' | 'approved' | 'registered';
type ForgotStep = 'email' | 'otp' | 'new_password' | 'success';
type AuthPhase = 'idle' | 'loading' | 'success';

const FORM_LAYOUT = LinearTransition.duration(200).easing(Easing.out(Easing.cubic));
const THIN_BORDER = 0.9;
const THICK_BORDER = 2.5;

export default function AuthScreen() {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const { email: emailParam } = useLocalSearchParams<{ email?: string }>();
  useEffect(() => {
    if (typeof emailParam === 'string' && emailParam) setEmail(emailParam);
  }, [emailParam]);
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [studentId, setStudentId] = useState('');
  const [group, setGroup] = useState('Group 1');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<'student' | 'rep'>('student');
  const [approvalState, setApprovalState] = useState<ApprovalState>('idle');
  const [authLoading, setAuthLoading] = useState(false);
  const [authPhase, setAuthPhase] = useState<AuthPhase>('idle');
  const [ctaFullWidth, setCtaFullWidth] = useState(0);
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [focusedField, setFocusedField] = useState<
    'fullName' | 'email' | 'password' | 'phone' | 'studentId' | null
  >(null);
  const [scrollViewportH, setScrollViewportH] = useState(0);
  const [scrollContentH, setScrollContentH] = useState(0);
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  // Forgot Password State
  const [forgotModalVisible, setForgotModalVisible] = useState(false);
  const [forgotStep, setForgotStep] = useState<ForgotStep>('email');
  const [resetEmail, setResetEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resendCountdown, setResendCountdown] = useState(0);
  const [otpVerified, setOtpVerified] = useState(false);
  const [clipboardOtpAvailable, setClipboardOtpAvailable] = useState(false);
  const [forgotFocused, setForgotFocused] = useState<
    'email' | 'newPassword' | 'confirmPassword' | null
  >(null);
  const lastAutoSubmittedOtpRef = useRef<string>('');

  // Class Access Code Verification State (Required after signing up or for unverified students)
  const [accessCodeModalVisible, setAccessCodeModalVisible] = useState(false);
  const [accessCodeInput, setAccessCodeInput] = useState('');
  const [accessCodeLoading, setAccessCodeLoading] = useState(false);
  const [accessCodeError, setAccessCodeError] = useState<string | null>(null);
  const [accessCodeMatchedCohort, setAccessCodeMatchedCohort] = useState<CohortInfo | null>(null);
  const [accessSuccess, setAccessSuccess] = useState(false);
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);

  // Animation values for the approval modal
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.8)).current;
  const checkScale = useRef(new Animated.Value(0)).current;

  const { isAuthenticated } = useAuth();
  const { isDarkMode: isDark, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(24, insets.bottom + 16);

  const modeProgress = useSharedValue(isLogin ? 0 : 1);
  const topSpacerH = useSharedValue(0);
  const ctaMorph = useSharedValue(0);
  const successMix = useSharedValue(0);
  const checkPop = useSharedValue(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    modeProgress.value = withTiming(isLogin ? 0 : 1, {
      duration: 210,
      easing: Easing.out(Easing.cubic),
    });
  }, [isLogin, modeProgress]);

  useEffect(() => {
    const isMorphed = authPhase !== 'idle';
    ctaMorph.value = withSpring(isMorphed ? 1 : 0, {
      damping: 18,
      stiffness: 230,
      mass: 0.75,
    });

    if (authPhase === 'success') {
      successMix.value = withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) });
      checkPop.value = 0;
      checkPop.value = withDelay(
        60,
        withSpring(1, { damping: 12, stiffness: 240, mass: 0.7 })
      );
    } else {
      successMix.value = withTiming(0, { duration: 180 });
      checkPop.value = withTiming(0, { duration: 120 });
    }
  }, [authPhase, ctaMorph, successMix, checkPop]);

  useEffect(() => {
    if (scrollViewportH > 0 && scrollContentH > 0) {
      const target = Math.max(0, (scrollViewportH - scrollContentH - bottomPad - 12) / 2);
      topSpacerH.value = withTiming(target, {
        duration: 210,
        easing: Easing.out(Easing.cubic),
      });
    }
  }, [scrollViewportH, scrollContentH, bottomPad, topSpacerH]);

  const topSpacerStyle = useAnimatedStyle(() => ({
    height: topSpacerH.value,
  }));

  const heroTopStyle = useAnimatedStyle(() => ({
    paddingTop: interpolate(modeProgress.value, [0, 1], [14, 6]),
    paddingBottom: interpolate(modeProgress.value, [0, 1], [24, 16]),
  }));

  // The live 3D logo is drawn at 104px and scaled down for the sign-up form.
  // The negative margin gives back the space the smaller logo no longer needs.
  const heroLogoRingStyle = useAnimatedStyle(() => {
    const scale = interpolate(modeProgress.value, [0, 1], [1, 76 / 104]);
    return {
      transform: [{ scale }],
      marginTop: interpolate(modeProgress.value, [0, 1], [0, -14]),
      marginBottom: interpolate(modeProgress.value, [0, 1], [22, 0]),
    };
  });

  const morphInputWrapStyle = useAnimatedStyle(() => ({
    marginBottom: interpolate(modeProgress.value, [0, 1], [15, 11]),
  }));

  const morphInputRowStyle = useAnimatedStyle(() => ({
    minHeight: interpolate(modeProgress.value, [0, 1], [52, 46]),
  }));

  const morphSubmitBtnStyle = useAnimatedStyle(() => {
    const circleSize = interpolate(modeProgress.value, [0, 1], [54, 50]);
    const baseStyle: any = {
      height: circleSize,
      borderRadius: interpolate(ctaMorph.value, [0, 1], [16, circleSize / 2]),
      marginBottom: interpolate(modeProgress.value, [0, 1], [16, 14]),
      alignSelf: 'center',
    };
    if (ctaFullWidth > 0) {
      baseStyle.width = interpolate(ctaMorph.value, [0, 1], [ctaFullWidth, circleSize]);
    } else {
      baseStyle.width = '100%';
    }
    return baseStyle;
  });

  const ctaLabelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ctaMorph.value, [0, 0.45], [1, 0], 'clamp'),
    transform: [{ scale: interpolate(ctaMorph.value, [0, 0.45], [1, 0.85], 'clamp') }],
  }));

  const ctaSuccessBgStyle = useAnimatedStyle(() => ({
    opacity: successMix.value,
  }));

  const ctaCheckStyle = useAnimatedStyle(() => ({
    opacity: checkPop.value,
    transform: [{ scale: interpolate(checkPop.value, [0, 1], [0.4, 1]) }],
  }));

  useEffect(() => {
    safeStorage.getItem('@lecta_keep_signed_in').then((val) => {
      if (val === 'false') setKeepSignedIn(false);
      else if (val === 'true') setKeepSignedIn(true);
    }).catch(() => {});
  }, []);

  const ui = {
    rootBg: colors.background,
    label: colors.textSecondary,
    inputBg: colors.card,
    inputFocusedBg: colors.card,
    inputBorder: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
    inputFocusedBorder: colors.lavenderText,
    inputText: colors.text,
    placeholder: colors.textMuted,
    icon: colors.textMuted,
    iconFocused: colors.lavenderText,
    groupBg: colors.card,
    groupBorder: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
    groupText: colors.textSecondary,
    groupActiveBg: colors.lavender,
    groupActiveBorder: colors.lavender,
    groupActiveText: colors.lavenderText,
    link: colors.lavenderText,
    mutedText: colors.textMuted,
    modalCardBg: isDark ? '#1a1a1f' : '#ffffff',
    modalCardBorder: isDark ? '#26262d' : 'transparent',
    modalIconWrapBg: isDark ? '#26262d' : '#f6f6f8',
    modalIconWrapBorder: isDark ? '#3f3f46' : '#ececef',
    modalTitle: isDark ? '#ffffff' : '#111114',
    modalSub: isDark ? '#a1a1aa' : '#5f5f6b',
    modalInputBg: isDark ? '#161922' : '#f6f6f8',
    modalInputBorder: isDark ? '#272c3a' : '#ececef',
    modalInputText: isDark ? '#f6f6f8' : '#111114',
    modalPlaceholder: isDark ? '#5f5f6b' : '#a1a1aa',
    modalIcon: isDark ? '#5f5f6b' : '#a1a1aa',
    modalLink: isDark ? '#d4d4d4' : '#171717',
    modalErrorBg: isDark ? 'rgba(127, 29, 29, 0.32)' : '#fef2f2',
    modalErrorBorder: isDark ? '#991b1b' : '#fecaca',
    modalErrorText: isDark ? '#fca5a5' : '#d0544e',
    navBtnBg: isDark ? '#26262d' : '#f4f4f7',
    stepBadgeBg: isDark ? '#73737340' : '#f4f4f5',
    stepBadgeBorder: isDark ? '#171717' : '#e5e5e5',
    stepBadgeText: isDark ? '#d4d4d4' : '#171717',
    stepIconBg: isDark ? '#73737335' : '#f4f4f5',
    stepIconBorder: isDark ? '#73737360' : '#e5e5e5',
    errorBg: colors.peach,
    errorBorder: colors.peach,
    errorText: colors.peachText,
    otpRowBg: isDark ? '#171717' : '#f6f6f8',
  };

  // Full-screen pages render in a Modal, outside the safe-area context, so pad
  // them with the screen's measured insets (with a sensible floor for notches).
  const pageTopInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? StatusBar.currentHeight ?? 24 : 47
  );
  const pageBottomInset = Math.max(insets.bottom, 12);

  // Flat grey fields for the full-screen reset / verification pages
  const fieldBg = isDark ? 'rgba(255,255,255,0.07)' : '#ebebf0';
  const fieldFocusBg = isDark ? 'rgba(255,255,255,0.11)' : '#e1e1e8';
  const formatCountdown = (secs: number) =>
    `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;

  const switchTab = (toLogin: boolean, preserveEmail?: string) => {
    setIsLogin(toLogin);
    setAuthPhase('idle');
    setAuthLoading(false);
    setAuthError(null);
    setFocusedField(null);
    setEmail(preserveEmail !== undefined ? preserveEmail : '');
    setPassword('');
    setFullName('');
    setPhone('');
    setStudentId('');
    setGroup('Group 1');
    setShowPassword(false);
    scrollViewRef.current?.scrollTo({ y: 0, animated: true });
  };

  // Resend OTP Countdown Timer
  useEffect(() => {
    let timer: any;
    if (resendCountdown > 0) {
      timer = setInterval(() => {
        setResendCountdown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [resendCountdown]);

  const openForgotPassword = () => {
    setResetEmail(email.trim());
    setResetOtp('');
    setNewPassword('');
    setConfirmPassword('');
    setResetError(null);
    setOtpVerified(false);
    setForgotFocused(null);
    lastAutoSubmittedOtpRef.current = '';
    setForgotStep('email');
    setForgotModalVisible(true);
  };

  // Detect clipboard content when OTP step is active or app returns from Mail/Messages
  useEffect(() => {
    if (!forgotModalVisible || forgotStep !== 'otp') {
      setClipboardOtpAvailable(false);
      return;
    }

    const checkClipboard = async () => {
      try {
        const has = await Clipboard.hasStringAsync();
        setClipboardOtpAvailable(has);
      } catch {
        setClipboardOtpAvailable(false);
      }
    };

    checkClipboard();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkClipboard();
    });
    return () => sub.remove();
  }, [forgotModalVisible, forgotStep]);

  const handlePasteOtpFromClipboard = async () => {
    try {
      const raw = await Clipboard.getStringAsync();
      const exact = raw.match(new RegExp('(?:^|[^0-9])([0-9]{' + EMAIL_CODE_LENGTH + '})(?![0-9])'));
      const digits = (exact ? exact[1] : raw.replace(/\D/g, '')).slice(0, EMAIL_CODE_LENGTH);
      if (digits.length > 0) {
        setResetError(null);
        setResetOtp(digits);
      } else {
        setResetError(`No ${EMAIL_CODE_LENGTH}-digit code found in clipboard.`);
      }
    } catch {
      setResetError('Could not read clipboard.');
    }
  };

  const handleSendResetCode = async () => {
    const trimmedEmail = resetEmail.trim();
    if (!trimmedEmail) {
      setResetError('Enter your email address');
      return;
    }
    setResetLoading(true);
    setResetError(null);
    setOtpVerified(false);
    lastAutoSubmittedOtpRef.current = '';
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail);
      if (error) {
        setResetError(error.message);
      } else {
        setResetOtp('');
        setForgotStep('otp');
        setResendCountdown(60);
      }
    } catch (err: any) {
      setResetError(err.message || 'Could not send code.');
    } finally {
      setResetLoading(false);
    }
  };

  const handleVerifyOtp = async (codeOverride?: string) => {
    const trimmedOtp = (codeOverride ?? resetOtp).trim();
    if (!trimmedOtp || trimmedOtp.length < EMAIL_CODE_LENGTH) {
      setResetError(`Enter the ${EMAIL_CODE_LENGTH}-digit code`);
      return;
    }
    setResetLoading(true);
    setResetError(null);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: resetEmail.trim(),
        token: trimmedOtp,
        type: 'recovery',
      });
      if (error) {
        setResetError(error.message || 'Invalid or expired code.');
      } else {
        setOtpVerified(true);
        setTimeout(() => {
          setOtpVerified(false);
          setForgotStep('new_password');
        }, 850);
      }
    } catch (err: any) {
      setResetError(err.message || 'Verification failed.');
    } finally {
      setResetLoading(false);
    }
  };

  // Auto-submit as soon as every digit is entered or autofilled
  useEffect(() => {
    if (
      forgotModalVisible &&
      forgotStep === 'otp' &&
      resetOtp.length === EMAIL_CODE_LENGTH &&
      !resetLoading &&
      !otpVerified &&
      lastAutoSubmittedOtpRef.current !== resetOtp
    ) {
      lastAutoSubmittedOtpRef.current = resetOtp;
      handleVerifyOtp(resetOtp);
    }
  }, [forgotModalVisible, forgotStep, resetOtp, resetLoading, otpVerified]);

  const handleUpdatePassword = async () => {
    if (!newPassword) {
      setResetError('Please enter a new password');
      return;
    }
    if (newPassword.length < 6) {
      setResetError('Password must be at least 6 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setResetError('Passwords do not match');
      return;
    }
    setResetLoading(true);
    setResetError(null);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        setResetError(error.message);
      } else {
        setForgotStep('success');
      }
    } catch (err: any) {
      setResetError(err.message || 'Failed to update password');
    } finally {
      setResetLoading(false);
    }
  };

  const handleCodeChange = (val: string) => {
    const normalized = val.toUpperCase().replace(/\s+/g, '-');
    setAccessCodeInput(normalized);
    setAccessCodeError(null);

    // Codes are validated server-side on submit only (no per-keystroke lookups: prevents code enumeration).
    setAccessCodeMatchedCohort(null);
  };

  const handleVerifyAccessCode = async () => {
    if (!accessCodeInput.trim()) {
      setAccessCodeError('Please enter your class access code.');
      return;
    }

    setAccessCodeLoading(true);
    setAccessCodeError(null);

    const res = await validateCohortAccessCode(accessCodeInput);
    if (!res.valid || !res.cohort) {
      setAccessCodeLoading(false);
      setAccessCodeError(res.error || 'Invalid or expired code. Contact your Course Rep or Department Administrator.');
      return;
    }

    setAccessCodeMatchedCohort(res.cohort);

    let targetUserId = pendingUserId;
    if (!targetUserId) {
      const { data: userRes } = await supabase.auth.getUser();
      targetUserId = userRes?.user?.id || null;
    }

    if (targetUserId) {
      const applyRes = await applyCohortAccessCode(targetUserId, res.cohort);
      if (!applyRes.success) {
        setAccessCodeLoading(false);
        setAccessCodeError(applyRes.error || 'Failed to apply cohort code to profile.');
        return;
      }
    }

    setAccessSuccess(true);
    setAccessCodeLoading(false);

    setTimeout(() => {
      setAccessCodeModalVisible(false);
      router.replace('/(tabs)/dashboard');
    }, 1800);
  };

  const handleAuth = async () => {
    setAuthError(null);

    if (!isLogin) {
      if (!fullName.trim() || !email.trim() || !password || !studentId.trim()) {
        const msg = 'Please fill in Full Name, Email Address, Password, and Student ID.';
        setAuthError(msg);
        toast.fromAlert('Missing Fields', msg);
        return;
      }
      if (password.length < 6) {
        const msg = 'Password must be at least 6 characters long.';
        setAuthError(msg);
        return;
      }
    } else {
      if (!email.trim() || !password) {
        const msg = 'Please enter both your email address and password.';
        setAuthError(msg);
        return;
      }
    }

    setAuthLoading(true);
    setAuthPhase('loading');
    let succeeded = false;
    try {
      if (!isLogin) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              student_id: studentId.trim(),
              phone_number: phone.trim() || null,
              role,
              group,
            },
          },
        });

        if (error) {
          setAuthError(error.message);
          toast.fromAlert('Registration Failed', error.message);
          return;
        }

        if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          const msg = 'An account with this email already exists. Try signing in instead.';
          setAuthError(msg);
          toast.fromAlert('Account Exists', msg);
          return;
        }

        // Step 1: Register complete. Clear any auto-created session so user signs in explicitly
        if (data?.session) {
          try {
            await supabase.auth.signOut({ scope: 'local' });
          } catch {}
        }

        succeeded = true;
        setAuthPhase('success');
        await new Promise((resolve) => setTimeout(resolve, 650));
        if (!isMountedRef.current) return;

        // Bring up the animated "You're Registered!" card with "Redirecting to login..."
        if (role === 'rep') {
          setApprovalState('pending');
        } else {
          setApprovalState('registered');
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) {
          // Signed up but never entered the emailed code: send a fresh one and ask for it.
          if (/email not confirmed/i.test(error.message)) {
            setAuthError(null);
            router.push({ pathname: '/signup', params: { verifyEmail: email.trim() } });
            return;
          }
          setAuthError(error.message);
          toast.fromAlert('Sign In Failed', error.message);
          return;
        }

        await safeStorage.setItem('@lecta_keep_signed_in', keepSignedIn ? 'true' : 'false');

        // Step 2 & 3: Check if user has entered their class access code
        const currentUserId = data?.user?.id;
        const userMetaCohort = data?.user?.user_metadata?.cohort_code;
        const classJoined = data?.user?.user_metadata?.class_joined;

        // User has joined only if a valid class access code was applied
        const hasJoinedClass = !!(userMetaCohort || classJoined);

        succeeded = true;
        setAuthPhase('success');
        await new Promise((resolve) => setTimeout(resolve, 650));
        if (!isMountedRef.current) return;

        if (!hasJoinedClass) {
          if (currentUserId) setPendingUserId(currentUserId);
          setAccessCodeInput('');
          setAccessCodeMatchedCohort(null);
          setAccessSuccess(false);
          setAccessCodeError(null);
          setAccessCodeModalVisible(true);
          return;
        }

        // Step 4: Then dashboard
        router.replace('/(tabs)/dashboard');
      }
    } catch (err: any) {
      const msg = err?.message || 'Unable to connect right now. Please check your connection and try again.';
      setAuthError(msg);
      Alert.alert(isLogin ? 'Sign In Failed' : 'Registration Failed', msg);
    } finally {
      if (isMountedRef.current) {
        if (!succeeded || accessCodeModalVisible || !isLogin) {
          setAuthPhase('idle');
        }
        setAuthLoading(false);
      }
    }
  };

  // Drive the approval animation sequence
  useEffect(() => {
    if (approvalState === 'pending') {
      // Fade in the modal
      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
        Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true }),
      ]).start();

      // After 2.5s → switch to "Approved"
      const timer = setTimeout(() => {
        setApprovalState('approved');
        Animated.spring(checkScale, { toValue: 1, friction: 4, useNativeDriver: true }).start();
      }, 2500);

      return () => clearTimeout(timer);
    }

    if (approvalState === 'approved') {
      const savedEmail = email.trim();
      // After 2s showing approved → fade out and go to Login tab with Rep role selected
      const timer = setTimeout(() => {
        Animated.timing(fadeAnim, { toValue: 0, duration: 300, useNativeDriver: true }).start(() => {
          setApprovalState('idle');
          fadeAnim.setValue(0);
          scaleAnim.setValue(0.8);
          checkScale.setValue(0);
          setRole('rep');
          switchTab(true, savedEmail);
        });
      }, 2000);

      return () => clearTimeout(timer);
    }

    if (approvalState === 'registered') {
      const savedEmail = email.trim();
      // Fade in modal
      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
        Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true }),
      ]).start();

      // Bounce the icon
      Animated.spring(checkScale, { toValue: 1, friction: 4, useNativeDriver: true }).start();

      // After 2.5s → fade out and switch to Login with Student role selected
      const timer = setTimeout(() => {
        Animated.timing(fadeAnim, { toValue: 0, duration: 300, useNativeDriver: true }).start(() => {
          setApprovalState('idle');
          fadeAnim.setValue(0);
          scaleAnim.setValue(0.8);
          checkScale.setValue(0);
          setRole('student');
          switchTab(true, savedEmail);
        });
      }, 2500);

      return () => clearTimeout(timer);
    }
  }, [approvalState]);

  return (
    <View style={[styles.root, { backgroundColor: ui.rootBg }]}>
      <StatusBar barStyle={colors.statusBar} />

      {/* Layered Royal-Blue Backdrop */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <SvgLinearGradient id="authHeroBg" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor={colors.background} stopOpacity="1" />
              <Stop offset="60%" stopColor={colors.background} stopOpacity="1" />
              <Stop offset="100%" stopColor={colors.lavender} stopOpacity="1" />
            </SvgLinearGradient>
            <SvgRadialGradient id="authHalo" cx="50%" cy="24%" r="48%">
              <Stop offset="0%" stopColor={colors.lavender} stopOpacity={isDark ? '0.5' : '0.9'} />
              <Stop offset="100%" stopColor={colors.lavender} stopOpacity="0" />
            </SvgRadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#authHeroBg)" />
          <SvgCircle cx="50%" cy="24%" r="220" fill="url(#authHalo)" />
        </Svg>
      </View>

      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <ScrollView
            ref={scrollViewRef}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onLayout={(e: LayoutChangeEvent) => setScrollViewportH(e.nativeEvent.layout.height)}
            contentContainerStyle={[
              styles.sheetScrollContent,
              { paddingBottom: bottomPad },
            ]}
          >
            <Reanimated.View style={topSpacerStyle} />
            <View onLayout={(e: LayoutChangeEvent) => setScrollContentH(e.nativeEvent.layout.height)}>
              {/* ── EDITORIAL HERO HEADER (CENTERED) ── */}
              <Reanimated.View style={[styles.topSection, heroTopStyle]}>
                <StaggerPop index={0} triggerKey="hero" baseDelay={40} stepDelay={65}>
                  <View style={styles.logoStage}>
                    <Reanimated.View style={heroLogoRingStyle}>
                      <Logo3D size={104} />
                    </Reanimated.View>
                  </View>
                </StaggerPop>

                <StaggerPop index={1} triggerKey="hero" baseDelay={40} stepDelay={65}>
                  <Text style={[styles.appName, !isLogin && styles.appNameCompact, { color: colors.textMuted }]}>ECHO</Text>
                </StaggerPop>

                <StaggerPop index={2} triggerKey="hero" baseDelay={40} stepDelay={65}>
                  <Reanimated.View
                    key={isLogin ? 'hero-copy-login' : 'hero-copy-signup'}
                    entering={FadeIn.duration(170)}
                    exiting={FadeOut.duration(80)}
                    layout={FORM_LAYOUT}
                  >
                    <Text style={[styles.headline, !isLogin && styles.headlineCompact, { color: colors.text }]}>
                      {isLogin ? 'Welcome back' : 'Create your account'}
                    </Text>
                    <Text style={[styles.subtext, !isLogin && styles.subtextCompact, { color: colors.textSecondary }]}>
                      {isLogin
                        ? 'Sign in to access your classes, notes, and updates.'
                        : 'Set up your student profile to join your cohort.'}
                    </Text>
                  </Reanimated.View>
                </StaggerPop>
              </Reanimated.View>

              <View style={styles.formContainer}>
                {/* Inline Error Banner */}
                {authError && (
                  <Reanimated.View
                    entering={FadeInDown.duration(150)}
                    exiting={FadeOutUp.duration(100)}
                    layout={FORM_LAYOUT}
                    style={[styles.errorBanner, { backgroundColor: ui.errorBg, borderColor: ui.errorBorder }]}
                  >
                    <AlertCircle size={16} color={ui.errorText} style={{ marginRight: 8 }} />
                    <Text style={[styles.errorBannerText, { color: ui.errorText }]}>{authError}</Text>
                  </Reanimated.View>
                )}

                {/* Full Name — register only */}
                {!isLogin && (
                  <Reanimated.View
                    key="signup-fullName"
                    entering={FadeInDown.duration(180).delay(15).easing(Easing.out(Easing.cubic))}
                    exiting={FadeOutUp.duration(110).easing(Easing.in(Easing.cubic))}
                    layout={FORM_LAYOUT}
                  >
                    <View style={[styles.inputWrap, styles.inputWrapCompact]}>
                      <Text style={[styles.label, styles.labelCompact, { color: ui.label }]}>Full Name</Text>
                      <View
                        style={[
                          styles.inputRow,
                          styles.inputRowCompact,
                          {
                            backgroundColor: focusedField === 'fullName' ? ui.inputFocusedBg : ui.inputBg,
                            borderColor: focusedField === 'fullName' ? ui.inputFocusedBorder : ui.inputBorder,
                            borderWidth: focusedField === 'fullName' ? THICK_BORDER : THIN_BORDER,
                            paddingHorizontal: focusedField === 'fullName' ? 16.5 : 18,
                          },
                        ]}
                      >
                        <User size={17} color={focusedField === 'fullName' ? ui.iconFocused : ui.icon} />
                        <TextInput
                          style={[styles.input, styles.inputCompact, { color: ui.inputText }]}
                          placeholder="e.g. Kwame Boateng"
                          placeholderTextColor={ui.placeholder}
                          keyboardAppearance={isDark ? 'dark' : 'light'}
                          value={fullName}
                          onChangeText={(t) => {
                            setFullName(t);
                            if (authError) setAuthError(null);
                          }}
                          onFocus={() => setFocusedField('fullName')}
                          onBlur={() => setFocusedField((prev) => (prev === 'fullName' ? null : prev))}
                        />
                      </View>
                    </View>
                  </Reanimated.View>
                )}

                {/* Email */}
                <Reanimated.View layout={FORM_LAYOUT}>
                  <StaggerPop index={0} triggerKey="mount" baseDelay={210} stepDelay={52}>
                    <Reanimated.View style={[styles.inputWrap, morphInputWrapStyle]}>
                      <Text style={[styles.label, !isLogin && styles.labelCompact, { color: ui.label }]}>Email Address</Text>
                      <Reanimated.View
                        style={[
                          styles.inputRow,
                          morphInputRowStyle,
                          {
                            backgroundColor: focusedField === 'email' ? ui.inputFocusedBg : ui.inputBg,
                            borderColor: focusedField === 'email' ? ui.inputFocusedBorder : ui.inputBorder,
                            borderWidth: focusedField === 'email' ? THICK_BORDER : THIN_BORDER,
                            paddingHorizontal: focusedField === 'email' ? 16.5 : 18,
                          },
                        ]}
                      >
                        <Mail size={17} color={focusedField === 'email' ? ui.iconFocused : ui.icon} />
                        <TextInput
                          style={[styles.input, !isLogin && styles.inputCompact, { color: ui.inputText }]}
                          placeholder="Email address"
                          placeholderTextColor={ui.placeholder}
                          keyboardAppearance={isDark ? 'dark' : 'light'}
                          value={email}
                          onChangeText={(t) => {
                            setEmail(t);
                            if (authError) setAuthError(null);
                          }}
                          onFocus={() => setFocusedField('email')}
                          onBlur={() => setFocusedField((prev) => (prev === 'email' ? null : prev))}
                          keyboardType="email-address"
                          autoCapitalize="none"
                          autoCorrect={false}
                        />
                      </Reanimated.View>
                    </Reanimated.View>
                  </StaggerPop>
                </Reanimated.View>

                {/* Password */}
                <Reanimated.View layout={FORM_LAYOUT}>
                  <StaggerPop index={1} triggerKey="mount" baseDelay={210} stepDelay={52}>
                    <Reanimated.View style={[styles.inputWrap, morphInputWrapStyle]}>
                      <View style={[styles.labelRow, !isLogin && styles.labelRowCompact]}>
                        <Text style={[styles.label, { color: ui.label, marginBottom: 0 }]}>Password</Text>
                        {!isLogin && (
                          <Text
                            style={[
                              styles.passwordHint,
                              { color: password.length >= 6 ? colors.mintText : ui.mutedText },
                            ]}
                          >
                            {password.length >= 6 ? '6+ chars ✓' : 'Min. 6 characters'}
                          </Text>
                        )}
                      </View>
                      <Reanimated.View
                        style={[
                          styles.inputRow,
                          morphInputRowStyle,
                          {
                            backgroundColor: focusedField === 'password' ? ui.inputFocusedBg : ui.inputBg,
                            borderColor: focusedField === 'password' ? ui.inputFocusedBorder : ui.inputBorder,
                            borderWidth: focusedField === 'password' ? THICK_BORDER : THIN_BORDER,
                            paddingHorizontal: focusedField === 'password' ? 16.5 : 18,
                          },
                        ]}
                      >
                        <Lock size={17} color={focusedField === 'password' ? ui.iconFocused : ui.icon} />
                        <TextInput
                          style={[styles.input, !isLogin && styles.inputCompact, { color: ui.inputText }]}
                          placeholder="Enter your password"
                          placeholderTextColor={ui.placeholder}
                          keyboardAppearance={isDark ? 'dark' : 'light'}
                          value={password}
                          onChangeText={(t) => {
                            setPassword(t);
                            if (authError) setAuthError(null);
                          }}
                          onFocus={() => setFocusedField('password')}
                          onBlur={() => setFocusedField((prev) => (prev === 'password' ? null : prev))}
                          secureTextEntry={!showPassword}
                        />
                        <TouchableOpacity accessibilityRole="button"
                          onPress={() => setShowPassword(!showPassword)}
                          style={{ padding: 4 }}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          {showPassword
                            ? <EyeOff size={17} color={ui.icon} />
                            : <Eye size={17} color={ui.icon} />
                          }
                        </TouchableOpacity>
                      </Reanimated.View>
                    </Reanimated.View>
                  </StaggerPop>
                </Reanimated.View>

                {/* Student ID — register only */}
                {!isLogin && (
                  <Reanimated.View
                    key="signup-studentId"
                    entering={FadeInDown.duration(180).delay(35).easing(Easing.out(Easing.cubic))}
                    exiting={FadeOutUp.duration(110).easing(Easing.in(Easing.cubic))}
                    layout={FORM_LAYOUT}
                  >
                    <View style={[styles.inputWrap, styles.inputWrapCompact]}>
                      <Text style={[styles.label, styles.labelCompact, { color: ui.label }]}>Student ID</Text>
                      <View
                        style={[
                          styles.inputRow,
                          styles.inputRowCompact,
                          {
                            backgroundColor: focusedField === 'studentId' ? ui.inputFocusedBg : ui.inputBg,
                            borderColor: focusedField === 'studentId' ? ui.inputFocusedBorder : ui.inputBorder,
                            borderWidth: focusedField === 'studentId' ? THICK_BORDER : THIN_BORDER,
                            paddingHorizontal: focusedField === 'studentId' ? 16.5 : 18,
                          },
                        ]}
                      >
                        <IdCard size={17} color={focusedField === 'studentId' ? ui.iconFocused : ui.icon} />
                        <TextInput
                          style={[styles.input, styles.inputCompact, { color: ui.inputText }]}
                          placeholder="e.g. 2026/LAW/089 or ENG/22/045"
                          placeholderTextColor={ui.placeholder}
                          keyboardAppearance={isDark ? 'dark' : 'light'}
                          value={studentId}
                          onChangeText={(t) => {
                            setStudentId(t);
                            if (authError) setAuthError(null);
                          }}
                          onFocus={() => setFocusedField('studentId')}
                          onBlur={() => setFocusedField((prev) => (prev === 'studentId' ? null : prev))}
                          autoCapitalize="characters"
                        />
                      </View>
                    </View>
                  </Reanimated.View>
                )}

                {/* Phone — register only (optional) */}
                {!isLogin && (
                  <Reanimated.View
                    key="signup-phone"
                    entering={FadeInDown.duration(180).delay(55).easing(Easing.out(Easing.cubic))}
                    exiting={FadeOutUp.duration(110).easing(Easing.in(Easing.cubic))}
                    layout={FORM_LAYOUT}
                  >
                    <View style={[styles.inputWrap, styles.inputWrapCompact]}>
                      <View style={[styles.labelRow, styles.labelRowCompact]}>
                        <Text style={[styles.label, { color: ui.label, marginBottom: 0 }]}>Phone Number</Text>
                        <Text style={[styles.optionalTag, { color: ui.mutedText }]}>Optional</Text>
                      </View>
                      <View
                        style={[
                          styles.inputRow,
                          styles.inputRowCompact,
                          {
                            backgroundColor: focusedField === 'phone' ? ui.inputFocusedBg : ui.inputBg,
                            borderColor: focusedField === 'phone' ? ui.inputFocusedBorder : ui.inputBorder,
                            borderWidth: focusedField === 'phone' ? THICK_BORDER : THIN_BORDER,
                            paddingHorizontal: focusedField === 'phone' ? 16.5 : 18,
                          },
                        ]}
                      >
                        <Phone size={17} color={focusedField === 'phone' ? ui.iconFocused : ui.icon} />
                        <TextInput
                          style={[styles.input, styles.inputCompact, { color: ui.inputText }]}
                          placeholder="+233 55 533 1234"
                          placeholderTextColor={ui.placeholder}
                          keyboardAppearance={isDark ? 'dark' : 'light'}
                          keyboardType="phone-pad"
                          value={phone}
                          onChangeText={setPhone}
                          onFocus={() => setFocusedField('phone')}
                          onBlur={() => setFocusedField((prev) => (prev === 'phone' ? null : prev))}
                        />
                      </View>
                    </View>
                  </Reanimated.View>
                )}

                {/* Group Selection — register only */}
                {!isLogin && (
                  <Reanimated.View
                    key="signup-group"
                    entering={FadeInDown.duration(180).delay(75).easing(Easing.out(Easing.cubic))}
                    exiting={FadeOutUp.duration(110).easing(Easing.in(Easing.cubic))}
                    layout={FORM_LAYOUT}
                  >
                    <View style={[styles.inputWrap, { marginBottom: 14 }]}>
                      <Text style={[styles.label, styles.labelCompact, { color: ui.label }]}>Class Group</Text>
                      <View style={{ flexDirection: 'row', gap: 10 }}>
                        {(['Group 1', 'Group 2'] as const).map((g) => {
                          const active = group === g;
                          return (
                            <TouchableOpacity accessibilityRole="button"
                              key={g}
                              style={[
                                styles.groupOption,
                                styles.groupOptionCompact,
                                {
                                  backgroundColor: ui.groupBg,
                                  borderColor: ui.groupBorder,
                                  borderWidth: active ? THICK_BORDER : THIN_BORDER,
                                },
                                active && { backgroundColor: ui.groupActiveBg, borderColor: ui.groupActiveBorder },
                              ]}
                              activeOpacity={0.8}
                              onPress={() => setGroup(g)}
                            >
                              <Text
                                style={[
                                  styles.groupOptionText,
                                  { color: ui.groupText },
                                  active && { color: ui.groupActiveText, fontWeight: '700' },
                                ]}
                              >
                                {g}
                              </Text>
                              {active && <CheckCircle2 size={15} color={ui.groupActiveText} />}
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  </Reanimated.View>
                )}

                {/* Keep me signed in & Forgot password — login only */}
                {isLogin && (
                  <Reanimated.View
                    key="login-meta"
                    entering={FadeInDown.duration(170).delay(20).easing(Easing.out(Easing.cubic))}
                    exiting={FadeOutUp.duration(100).easing(Easing.in(Easing.cubic))}
                    layout={FORM_LAYOUT}
                  >
                    <View style={styles.loginMetaRow}>
                      <TouchableOpacity
                        style={styles.keepSignedInRow}
                        activeOpacity={0.75}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: keepSignedIn }}
                        onPress={() => {
                          const next = !keepSignedIn;
                          setKeepSignedIn(next);
                          safeStorage.setItem('@lecta_keep_signed_in', next ? 'true' : 'false').catch(() => {});
                        }}
                      >
                        <View
                          style={[
                            styles.checkboxBox,
                            {
                              borderColor: keepSignedIn ? colors.primary : ui.inputBorder,
                              backgroundColor: keepSignedIn ? colors.primary : ui.inputBg,
                              borderWidth: keepSignedIn ? 1.5 : THIN_BORDER,
                            },
                          ]}
                        >
                          {keepSignedIn && <Check size={13} color={colors.onPrimary} strokeWidth={3} />}
                        </View>
                        <Text style={[styles.keepSignedInText, { color: ui.label }]}>
                          Keep me signed in
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity accessibilityRole="button" onPress={openForgotPassword} activeOpacity={0.7}>
                        <Text style={[styles.forgotText, { color: ui.link }]}>Forgot password?</Text>
                      </TouchableOpacity>
                    </View>
                  </Reanimated.View>
                )}

                {/* Primary Gradient CTA */}
                <Reanimated.View layout={FORM_LAYOUT}>
                  <StaggerPop index={3} triggerKey="mount" baseDelay={210} stepDelay={52}>
                    <View
                      style={{ width: '100%', alignItems: 'center' }}
                      onLayout={(e: LayoutChangeEvent) => setCtaFullWidth(e.nativeEvent.layout.width)}
                    >
                      <Reanimated.View style={[styles.submitBtn, morphSubmitBtnStyle]}>
                        <TouchableOpacity accessibilityRole="button"
                          style={styles.submitTouchable}
                          activeOpacity={0.88}
                          onPress={handleAuth}
                          disabled={authLoading || authPhase !== 'idle'}
                        >
                          <View style={StyleSheet.absoluteFill} pointerEvents="none">
                            <Svg width="100%" height="100%" preserveAspectRatio="none">
                              <Defs>
                                <SvgLinearGradient id="authCtaGrad" x1="0" y1="0" x2="1" y2="1">
                                  <Stop offset="0%" stopColor={colors.primary} stopOpacity="1" />
                                  <Stop offset="100%" stopColor={colors.primary} stopOpacity="1" />
                                </SvgLinearGradient>
                              </Defs>
                              <Rect x="0" y="0" width="100%" height="100%" fill="url(#authCtaGrad)" />
                            </Svg>
                          </View>

                          {/* White-dominant success fill overlay */}
                          <Reanimated.View
                            pointerEvents="none"
                            style={[
                              StyleSheet.absoluteFill,
                              {
                                backgroundColor: '#ffffff',
                                borderWidth: 2,
                                borderColor: '#d4d4d4',
                                borderRadius: 999,
                              },
                              ctaSuccessBgStyle,
                            ]}
                          />

                          {authPhase === 'loading' ? (
                            <Reanimated.View
                              key="cta-spinner"
                              entering={FadeIn.duration(140)}
                              exiting={FadeOut.duration(90)}
                            >
                              <ArcSpinner
                                size={24}
                                color={colors.onPrimary}
                                trackColor={isDark ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.22)'}
                              />
                            </Reanimated.View>
                          ) : authPhase === 'success' ? (
                            <Reanimated.View style={ctaCheckStyle}>
                              <Check size={24} color="#171717" strokeWidth={3.2} />
                            </Reanimated.View>
                          ) : (
                            <Reanimated.View style={[styles.submitInner, ctaLabelStyle]}>
                              <Text style={[styles.submitText, { color: colors.onPrimary }]} numberOfLines={1}>
                                {isLogin ? 'Sign In' : 'Create Account'}
                              </Text>
                              <ArrowRight size={18} color={colors.onPrimary} strokeWidth={2.2} />
                            </Reanimated.View>
                          )}
                        </TouchableOpacity>
                      </Reanimated.View>
                    </View>
                  </StaggerPop>
                </Reanimated.View>

                {/* Footer Mode Switch */}
                <Reanimated.View layout={FORM_LAYOUT}>
                  <StaggerPop index={4} triggerKey="mount" baseDelay={210} stepDelay={52}>
                    <View style={styles.footerSwitchRow}>
                      <Text style={[styles.footerSwitchLabel, { color: ui.mutedText }]}>
                        {isLogin ? 'New to Echo? ' : 'Already have an account? '}
                      </Text>
                      <TouchableOpacity accessibilityRole="button" onPress={() => (isLogin ? router.push('/signup') : switchTab(true))} activeOpacity={0.7}>
                        <Text style={[styles.footerSwitchAction, { color: ui.link }]}>
                          {isLogin ? 'Create an account' : 'Sign In'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </StaggerPop>
                </Reanimated.View>

              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* ── DONE REGISTERING / APPROVAL MODAL ── */}
      <Modal visible={approvalState !== 'idle'} transparent animationType="none">
        <View style={styles.modalOverlay}>
          <BlurView
            intensity={isDark ? 42 : 30}
            tint={isDark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          />
          <Animated.View
            style={[
              styles.approvalCard,
              {
                opacity: fadeAnim,
                transform: [{ scale: scaleAnim }],
              },
            ]}
          >
            <IridescentCardBg isDark={isDark} idPrefix="regCard" />
            {approvalState === 'pending' ? (
              <>
                <View
                  style={[
                    styles.borderlessIconTile,
                    { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.18)' : 'rgba(255, 255, 255, 0.85)' },
                  ]}
                >
                  <ArcSpinner size={34} color={colors.lavenderText} />
                </View>
                <Text style={[styles.approvalTitle, { color: ui.modalTitle }]}>Pending Approval</Text>
                <Text style={[styles.approvalSub, { color: ui.modalSub }]}>
                  Reviewing your Course Rep request…
                </Text>
              </>
            ) : approvalState === 'approved' ? (
              <>
                <VerifiedCheckAnimation
                  label="Verified"
                  size={74}
                  isDark={isDark}
                  triggerKey="rep-approved"
                />
                <Text style={[styles.approvalTitle, { color: ui.modalTitle, marginTop: 18 }]}>
                  Course Rep Ready
                </Text>
                <Text style={[styles.approvalSub, { color: ui.modalSub }]}>
                  Taking you to Sign In…
                </Text>
              </>
            ) : (
              /* ── STUDENT REGISTERED ── */
              <>
                <VerifiedCheckAnimation
                  label="Complete"
                  size={74}
                  isDark={isDark}
                  triggerKey="student-registered"
                />
                <Text style={[styles.approvalTitle, { color: ui.modalTitle, marginTop: 18 }]}>
                  Account Ready
                </Text>
                <Text style={[styles.approvalSub, { color: ui.modalSub }]}>
                  Taking you to Sign In…
                </Text>
              </>
            )}
          </Animated.View>
        </View>
      </Modal>

      {/* ── FORGOT PASSWORD (full-screen, 3 steps: email → code → new password) ── */}
      <Modal
        visible={forgotModalVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        statusBarTranslucent
        onRequestClose={() => setForgotModalVisible(false)}
      >
        <View style={[styles.pageRoot, { backgroundColor: colors.background }]}>
          <StatusBar barStyle={colors.statusBar} />
          <View style={{ flex: 1, paddingTop: pageTopInset, paddingBottom: pageBottomInset }}>
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              style={{ flex: 1 }}
            >
              {/* Back arrow */}
              <View style={styles.pageTopBar}>
                {forgotStep !== 'success' && !otpVerified ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={forgotStep === 'email' ? 'Close' : 'Back'}
                    onPress={() => {
                      setResetError(null);
                      lastAutoSubmittedOtpRef.current = '';
                      if (forgotStep === 'email') setForgotModalVisible(false);
                      else if (forgotStep === 'otp') setForgotStep('email');
                      else if (forgotStep === 'new_password') setForgotStep('otp');
                    }}
                    style={styles.pageBackBtn}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  >
                    <ArrowLeft size={24} color={colors.text} strokeWidth={2} />
                  </TouchableOpacity>
                ) : (
                  <View style={styles.pageBackBtn} />
                )}
              </View>

              <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={styles.pageScroll}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {/* STEP 1: Email */}
                {forgotStep === 'email' && (
                  <>
                    <Text style={[styles.pageTitle, { color: colors.text }]}>Reset password</Text>
                    <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>
                      Enter the email linked to your account and we'll send you a {EMAIL_CODE_LENGTH}-digit code
                    </Text>

                    <View
                      style={[
                        styles.pageField,
                        { backgroundColor: forgotFocused === 'email' ? fieldFocusBg : fieldBg },
                      ]}
                    >
                      <TextInput
                        style={[styles.pageFieldInput, { color: colors.text }]}
                        placeholder="Email address"
                        placeholderTextColor={colors.textMuted}
                        keyboardAppearance={isDark ? 'dark' : 'light'}
                        value={resetEmail}
                        onChangeText={(txt) => {
                          setResetEmail(txt);
                          setResetError(null);
                        }}
                        onFocus={() => setForgotFocused('email')}
                        onBlur={() => setForgotFocused((prev) => (prev === 'email' ? null : prev))}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoFocus
                        returnKeyType="send"
                        onSubmitEditing={handleSendResetCode}
                      />
                      {/\S+@\S+\.\S+/.test(resetEmail.trim()) && (
                        <CheckCircle2 size={18} color={colors.success} />
                      )}
                    </View>

                    {resetError && (
                      <View style={styles.pageErrorRow}>
                        <AlertCircle size={15} color={colors.danger} />
                        <Text style={[styles.pageErrorText, { color: colors.danger }]}>{resetError}</Text>
                      </View>
                    )}

                    <TouchableOpacity accessibilityRole="button" onPress={() => setForgotModalVisible(false)} style={styles.pageLinkBtn}>
                      <Text style={[styles.pageLink, { color: colors.blue }]}>Remembered it? Log in</Text>
                    </TouchableOpacity>
                  </>
                )}

                {/* STEP 2: emailed code (verification) */}
                {forgotStep === 'otp' && (
                  otpVerified ? (
                    <View style={styles.pageCenterState}>
                      <VerifiedCheckAnimation label="Verified" size={74} isDark={isDark} triggerKey="otp-ok" />
                      <Text style={[styles.pageTitle, { color: colors.text, marginTop: 20, textAlign: 'center' }]}>
                        Code verified
                      </Text>
                    </View>
                  ) : (
                    <>
                      <Text style={[styles.pageTitle, { color: colors.text }]}>{EMAIL_CODE_LENGTH}-digit code</Text>
                      <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>
                        Code sent to {resetEmail.trim() || 'your email'}
                      </Text>

                      <OtpCodeTiles
                        value={resetOtp}
                        onChangeText={(digits) => {
                          setResetOtp(digits);
                          setResetError(null);
                          if (digits.length < EMAIL_CODE_LENGTH) {
                            lastAutoSubmittedOtpRef.current = '';
                          }
                        }}
                        length={EMAIL_CODE_LENGTH}
                        isDark={isDark}
                        hasError={!!resetError}
                        disabled={resetLoading}
                        accentColor={colors.blue}
                      />

                      {resetError && (
                        <View style={[styles.pageErrorRow, { marginTop: 0, marginBottom: 14 }]}>
                          <AlertCircle size={15} color={colors.danger} />
                          <Text style={[styles.pageErrorText, { color: colors.danger }]}>{resetError}</Text>
                        </View>
                      )}

                      {resetLoading ? (
                        <View style={styles.pageInlineRow}>
                          <ArcSpinner size={15} color={colors.text} />
                          <Text style={[styles.pageStatusText, { color: colors.text }]}>Verifying…</Text>
                        </View>
                      ) : resendCountdown > 0 ? (
                        <Text style={[styles.pageStatusText, { color: colors.text }]}>
                          Resend code in {formatCountdown(resendCountdown)}
                        </Text>
                      ) : (
                        <TouchableOpacity accessibilityRole="button" onPress={handleSendResetCode} disabled={resetLoading}>
                          <Text style={[styles.pageStatusText, { color: colors.text, textDecorationLine: 'underline' }]}>
                            Resend code
                          </Text>
                        </TouchableOpacity>
                      )}

                      {clipboardOtpAvailable && !resetLoading && resetOtp.length < EMAIL_CODE_LENGTH && (
                        <TouchableOpacity accessibilityRole="button" onPress={handlePasteOtpFromClipboard} style={styles.pageLinkBtn}>
                          <Text style={[styles.pageLink, { color: colors.blue }]}>Paste code from clipboard</Text>
                        </TouchableOpacity>
                      )}

                      <TouchableOpacity
                        accessibilityRole="button"
                        onPress={() => {
                          setResetError(null);
                          lastAutoSubmittedOtpRef.current = '';
                          setForgotStep('email');
                        }}
                        style={styles.pageLinkBtn}
                      >
                        <Text style={[styles.pageLink, { color: colors.blue }]}>Wrong email? Change it</Text>
                      </TouchableOpacity>
                    </>
                  )
                )}

                {/* STEP 3: New password */}
                {forgotStep === 'new_password' && (
                  <>
                    <Text style={[styles.pageTitle, { color: colors.text }]}>New password</Text>
                    <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>
                      Choose a password you haven't used before
                    </Text>

                    <View
                      style={[
                        styles.pageField,
                        { backgroundColor: forgotFocused === 'newPassword' ? fieldFocusBg : fieldBg },
                      ]}
                    >
                      <TextInput
                        style={[styles.pageFieldInput, { color: colors.text }]}
                        placeholder="New password"
                        placeholderTextColor={colors.textMuted}
                        keyboardAppearance={isDark ? 'dark' : 'light'}
                        value={newPassword}
                        onChangeText={(txt) => {
                          setNewPassword(txt);
                          setResetError(null);
                        }}
                        onFocus={() => setForgotFocused('newPassword')}
                        onBlur={() => setForgotFocused((prev) => (prev === 'newPassword' ? null : prev))}
                        secureTextEntry={!showNewPassword}
                        autoFocus
                      />
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Toggle password visibility" onPress={() => setShowNewPassword(!showNewPassword)} style={{ padding: 4 }}>
                        {showNewPassword ? <EyeOff size={19} color={colors.textMuted} /> : <Eye size={19} color={colors.textMuted} />}
                      </TouchableOpacity>
                    </View>

                    <View
                      style={[
                        styles.pageField,
                        { backgroundColor: forgotFocused === 'confirmPassword' ? fieldFocusBg : fieldBg, marginTop: 12 },
                      ]}
                    >
                      <TextInput
                        style={[styles.pageFieldInput, { color: colors.text }]}
                        placeholder="Confirm password"
                        placeholderTextColor={colors.textMuted}
                        keyboardAppearance={isDark ? 'dark' : 'light'}
                        value={confirmPassword}
                        onChangeText={(txt) => {
                          setConfirmPassword(txt);
                          setResetError(null);
                        }}
                        onFocus={() => setForgotFocused('confirmPassword')}
                        onBlur={() => setForgotFocused((prev) => (prev === 'confirmPassword' ? null : prev))}
                        secureTextEntry={!showConfirmPassword}
                      />
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Toggle password visibility" onPress={() => setShowConfirmPassword(!showConfirmPassword)} style={{ padding: 4 }}>
                        {showConfirmPassword ? <EyeOff size={19} color={colors.textMuted} /> : <Eye size={19} color={colors.textMuted} />}
                      </TouchableOpacity>
                    </View>

                    {/* Live checks */}
                    <View style={{ marginTop: 18, gap: 8 }}>
                      {[
                        { ok: newPassword.length >= 6, label: 'At least 6 characters' },
                        { ok: confirmPassword.length > 0 && newPassword === confirmPassword, label: 'Passwords match' },
                      ].map((c) => (
                        <View key={c.label} style={styles.pageInlineRow}>
                          {c.ok ? (
                            <CheckCircle2 size={16} color={colors.success} />
                          ) : (
                            <View style={[styles.pageCheckDot, { borderColor: colors.textMuted }]} />
                          )}
                          <Text style={[styles.pageCheckText, { color: c.ok ? colors.text : colors.textMuted }]}>{c.label}</Text>
                        </View>
                      ))}
                    </View>

                    {resetError && (
                      <View style={styles.pageErrorRow}>
                        <AlertCircle size={15} color={colors.danger} />
                        <Text style={[styles.pageErrorText, { color: colors.danger }]}>{resetError}</Text>
                      </View>
                    )}
                  </>
                )}

                {/* STEP 4: Success */}
                {forgotStep === 'success' && (
                  <View style={styles.pageCenterState}>
                    <VerifiedCheckAnimation label="Complete" size={78} isDark={isDark} triggerKey="pwd-reset-done" />
                    <Text style={[styles.pageTitle, { color: colors.text, marginTop: 20, textAlign: 'center' }]}>
                      Password updated
                    </Text>
                    <Text style={[styles.pageSubtitle, { color: colors.textMuted, textAlign: 'center' }]}>
                      You're all set. Sign in with your new password.
                    </Text>
                  </View>
                )}
              </ScrollView>

              {/* Bottom action */}
              {(forgotStep === 'email' || forgotStep === 'new_password' || forgotStep === 'success') && (
                <View style={styles.pageFooter}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    style={[styles.pagePrimaryBtn, { backgroundColor: colors.primary }, resetLoading && { opacity: 0.8 }]}
                    onPress={
                      forgotStep === 'email'
                        ? handleSendResetCode
                        : forgotStep === 'new_password'
                        ? handleUpdatePassword
                        : () => {
                            setForgotModalVisible(false);
                            setEmail(resetEmail);
                            setPassword('');
                          }
                    }
                    disabled={resetLoading}
                    activeOpacity={0.86}
                  >
                    {resetLoading ? (
                      <ArcSpinner size={22} color={colors.onPrimary} />
                    ) : (
                      <Text style={[styles.pagePrimaryBtnText, { color: colors.onPrimary }]}>
                        {forgotStep === 'email' ? 'Send code' : forgotStep === 'new_password' ? 'Update password' : 'Back to sign in'}
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </KeyboardAvoidingView>
          </View>
        </View>
      </Modal>

      {/* ── CLASS ACCESS CODE VERIFICATION (full-screen) ── */}
      <Modal
        visible={accessCodeModalVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        statusBarTranslucent
        onRequestClose={() => {}}
      >
        <View style={[styles.pageRoot, { backgroundColor: colors.background }]}>
          <StatusBar barStyle={colors.statusBar} />
          <View style={{ flex: 1, paddingTop: pageTopInset, paddingBottom: pageBottomInset }}>
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              style={{ flex: 1 }}
            >
              <View style={styles.pageTopBar}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Log out"
                  onPress={async () => {
                    setAccessCodeModalVisible(false);
                    try {
                      await supabase.auth.signOut();
                    } catch {}
                    switchTab(true);
                  }}
                  style={styles.pageBackBtn}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <ArrowLeft size={24} color={colors.text} strokeWidth={2} />
                </TouchableOpacity>
              </View>

              <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={styles.pageScroll}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {accessSuccess ? (
                  <View style={styles.pageCenterState}>
                    <VerifiedCheckAnimation label="Verified" size={74} isDark={isDark} triggerKey="access-ok" />
                    <Text style={[styles.pageTitle, { color: colors.text, marginTop: 20, textAlign: 'center' }]}>
                      You're in
                    </Text>
                    <Text style={[styles.pageSubtitle, { color: colors.textMuted, textAlign: 'center' }]}>
                      Joined {accessCodeMatchedCohort?.programmeName || 'your class'}
                      {accessCodeMatchedCohort?.yearLevel ? ` (${accessCodeMatchedCohort.yearLevel})` : ''}. Syncing your timetable…
                    </Text>
                    <ArcSpinner size={20} color={colors.textMuted} style={{ marginTop: 18 }} />
                  </View>
                ) : (
                  <>
                    <Text style={[styles.pageTitle, { color: colors.text }]}>Class code</Text>
                    <Text style={[styles.pageSubtitle, { color: colors.textMuted }]}>
                      Enter the code from your Course Rep or department to join your class
                    </Text>

                    <View
                      style={[
                        styles.pageField,
                        { backgroundColor: fieldBg },
                      ]}
                    >
                      <TextInput
                        style={[styles.pageFieldInput, styles.pageCodeInput, { color: colors.text }]}
                        placeholder="e.g. LAW-300"
                        placeholderTextColor={colors.textMuted}
                        keyboardAppearance={isDark ? 'dark' : 'light'}
                        value={accessCodeInput}
                        onChangeText={handleCodeChange}
                        autoCapitalize="characters"
                        autoCorrect={false}
                        autoFocus
                        returnKeyType="go"
                        onSubmitEditing={handleVerifyAccessCode}
                      />
                      {accessCodeMatchedCohort && <CheckCircle2 size={18} color={colors.success} />}
                    </View>

                    {accessCodeMatchedCohort && (
                      <Text style={[styles.pageStatusText, { color: colors.text, marginTop: 14 }]}>
                        {accessCodeMatchedCohort.programmeName} · {accessCodeMatchedCohort.yearLevel}
                      </Text>
                    )}

                    {accessCodeError && (
                      <View style={styles.pageErrorRow}>
                        <AlertCircle size={15} color={colors.danger} />
                        <Text style={[styles.pageErrorText, { color: colors.danger }]}>{accessCodeError}</Text>
                      </View>
                    )}

                    <Text style={[styles.pageHint, { color: colors.textMuted }]}>Sample codes</Text>
                    <View style={styles.pageChipWrap}>
                      {['LAW-300', 'ENG-200', 'MED-400', 'CS-300', 'NUR-200', 'LECTA-2026'].map((sampleCode) => {
                        const active = accessCodeInput === sampleCode;
                        return (
                          <TouchableOpacity
                            accessibilityRole="button"
                            key={sampleCode}
                            style={[styles.pageChip, { backgroundColor: active ? colors.text : fieldBg }]}
                            onPress={() => handleCodeChange(sampleCode)}
                          >
                            <Text style={[styles.pageChipText, { color: active ? colors.background : colors.textSecondary }]}>
                              {sampleCode}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    <TouchableOpacity
                      accessibilityRole="button"
                      style={styles.pageLinkBtn}
                      onPress={async () => {
                        setAccessCodeModalVisible(false);
                        try {
                          await supabase.auth.signOut();
                        } catch {}
                        switchTab(true);
                      }}
                    >
                      <Text style={[styles.pageLink, { color: colors.blue }]}>Use a different account? Log out</Text>
                    </TouchableOpacity>
                  </>
                )}
              </ScrollView>

              {!accessSuccess && (
                <View style={styles.pageFooter}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    style={[styles.pagePrimaryBtn, { backgroundColor: colors.primary }, accessCodeLoading && { opacity: 0.8 }]}
                    onPress={handleVerifyAccessCode}
                    disabled={accessCodeLoading}
                    activeOpacity={0.86}
                  >
                    {accessCodeLoading ? (
                      <ArcSpinner size={22} color={colors.onPrimary} />
                    ) : (
                      <Text style={[styles.pagePrimaryBtnText, { color: colors.onPrimary }]}>Verify & continue</Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </KeyboardAvoidingView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// Iridescent pearlescent backdrop for modals (light pearl sheen / dark aurora sheen)
function IridescentCardBg({
  isDark,
  idPrefix,
}: {
  isDark: boolean;
  idPrefix: string;
}) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <SvgLinearGradient id={`${idPrefix}-base`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor={isDark ? '#0e1322' : '#f7fbff'} stopOpacity="1" />
            <Stop offset="50%" stopColor={isDark ? '#14192d' : '#f4f2ff'} stopOpacity="1" />
            <Stop offset="100%" stopColor={isDark ? '#12182b' : '#f9f5ff'} stopOpacity="1" />
          </SvgLinearGradient>
          <SvgRadialGradient id={`${idPrefix}-cyan`} cx="12%" cy="10%" r="58%">
            <Stop offset="0%" stopColor={isDark ? '#a3a3a3' : '#d4d4d4'} stopOpacity={isDark ? '0.24' : '0.45'} />
            <Stop offset="100%" stopColor={isDark ? '#a3a3a3' : '#d4d4d4'} stopOpacity="0" />
          </SvgRadialGradient>
          <SvgRadialGradient id={`${idPrefix}-violet`} cx="88%" cy="16%" r="55%">
            <Stop offset="0%" stopColor={isDark ? '#a3a3a3' : '#d4d4d4'} stopOpacity={isDark ? '0.26' : '0.45'} />
            <Stop offset="100%" stopColor={isDark ? '#a3a3a3' : '#d4d4d4'} stopOpacity="0" />
          </SvgRadialGradient>
          <SvgRadialGradient id={`${idPrefix}-rose`} cx="82%" cy="92%" r="58%">
            <Stop offset="0%" stopColor={isDark ? '#a3a3a3' : '#e5e5e5'} stopOpacity={isDark ? '0.16' : '0.32'} />
            <Stop offset="100%" stopColor={isDark ? '#a3a3a3' : '#e5e5e5'} stopOpacity="0" />
          </SvgRadialGradient>
          <SvgRadialGradient id={`${idPrefix}-blue`} cx="14%" cy="88%" r="54%">
            <Stop offset="0%" stopColor={isDark ? '#171717' : '#d4d4d4'} stopOpacity={isDark ? '0.22' : '0.38'} />
            <Stop offset="100%" stopColor={isDark ? '#171717' : '#d4d4d4'} stopOpacity="0" />
          </SvgRadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${idPrefix}-base)`} />
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${idPrefix}-cyan)`} />
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${idPrefix}-violet)`} />
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${idPrefix}-rose)`} />
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${idPrefix}-blue)`} />
      </Svg>
    </View>
  );
}

// Staggered spring-pop entrance helper for auth screen items
function StaggerPop({
  index,
  triggerKey,
  baseDelay = 40,
  stepDelay = 60,
  children,
}: {
  index: number;
  triggerKey?: string | number | boolean;
  baseDelay?: number;
  stepDelay?: number;
  children: React.ReactNode;
}) {
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(18);
  const scale = useSharedValue(0.95);

  useEffect(() => {
    const delay = baseDelay + index * stepDelay;
    opacity.value = 0;
    translateY.value = 18;
    scale.value = 0.95;

    opacity.value = withDelay(
      delay,
      withTiming(1, { duration: 340, easing: Easing.out(Easing.cubic) })
    );
    translateY.value = withDelay(
      delay,
      withSpring(0, { damping: 18, stiffness: 175, mass: 0.75 })
    );
    scale.value = withDelay(
      delay,
      withSpring(1, { damping: 18, stiffness: 175, mass: 0.75 })
    );
  }, [triggerKey, index, baseDelay, stepDelay, opacity, translateY, scale]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  return <Reanimated.View style={animStyle}>{children}</Reanimated.View>;
}
