import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  KeyboardAvoidingView, Platform, ScrollView, StyleSheet,
  Animated, Modal, Image, ActivityIndicator, StatusBar, useColorScheme, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  Mail, Lock, User, Phone, Eye, EyeOff,
  CheckCircle2, Clock, ShieldCheck, PartyPopper,
  KeyRound, X, ArrowLeft, AlertCircle, RefreshCw,
  GraduationCap, Sparkles,
} from 'lucide-react-native';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { validateCohortAccessCode, applyCohortAccessCode, CohortInfo } from '../lib/access-codes';

type ApprovalState = 'idle' | 'pending' | 'approved' | 'registered';
type ForgotStep = 'email' | 'otp' | 'new_password' | 'success';

export default function AuthScreen() {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [studentId, setStudentId] = useState('');
  const [group, setGroup] = useState('Group 1');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<'student' | 'rep'>('student');
  const [approvalState, setApprovalState] = useState<ApprovalState>('idle');
  const [authLoading, setAuthLoading] = useState(false);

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
  const systemColorScheme = useColorScheme();
  const { isDarkMode: appDarkMode } = useTheme();
  const isDark = systemColorScheme === 'dark' || appDarkMode;

  const ui = {
    rootBg: isDark ? '#000000' : '#0a1628',
    cardBg: isDark ? '#121212' : '#ffffff',
    cardBorder: isDark ? '#262626' : 'transparent',
    toggleBg: isDark ? '#1c1c1e' : '#f0f4ff',
    toggleInactiveText: isDark ? '#a1a1aa' : '#94a3b8',
    label: isDark ? '#e5e5e5' : '#374151',
    inputBg: isDark ? '#171717' : '#f8faff',
    inputBorder: isDark ? '#27272a' : '#dde5f0',
    inputText: isDark ? '#ffffff' : '#0f172a',
    placeholder: isDark ? '#737373' : '#9db1cc',
    icon: isDark ? '#94a3b8' : '#6b83a8',
    groupBg: isDark ? '#171717' : '#f8fafc',
    groupBorder: isDark ? '#27272a' : '#e2e8f0',
    groupText: isDark ? '#a1a1aa' : '#64748b',
    groupActiveBg: isDark ? '#1e3a8a38' : '#eff6ff',
    groupActiveBorder: isDark ? '#3b82f6' : '#2563eb',
    groupActiveText: isDark ? '#60a5fa' : '#2563eb',
    link: isDark ? '#60a5fa' : '#1d4ed8',
    modalCardBg: isDark ? '#18181b' : '#ffffff',
    modalCardBorder: isDark ? '#27272a' : 'transparent',
    modalIconWrapBg: isDark ? '#27272a' : '#f8fafc',
    modalIconWrapBorder: isDark ? '#3f3f46' : '#e2e8f0',
    modalTitle: isDark ? '#ffffff' : '#0f172a',
    modalSub: isDark ? '#a1a1aa' : '#64748b',
    navBtnBg: isDark ? '#27272a' : '#f1f5f9',
    stepBadgeBg: isDark ? '#1e3a8a40' : '#eff6ff',
    stepBadgeBorder: isDark ? '#3b82f6' : '#bfdbfe',
    stepBadgeText: isDark ? '#93c5fd' : '#1d4ed8',
    stepIconBg: isDark ? '#1e3a8a35' : '#eff6ff',
    stepIconBorder: isDark ? '#3b82f660' : '#bfdbfe',
    errorBg: isDark ? '#450a0a' : '#fef2f2',
    errorBorder: isDark ? '#7f1d1d' : '#fecaca',
    errorText: isDark ? '#fca5a5' : '#dc2626',
    otpRowBg: isDark ? '#171717' : '#f8fafc',
  };

  const switchTab = (toLogin: boolean, preserveEmail?: string) => {
    setIsLogin(toLogin);
    setEmail(preserveEmail !== undefined ? preserveEmail : '');
    setPassword('');
    setFullName('');
    setPhone('');
    setStudentId('');
    setGroup('Group 1');
    setShowPassword(false);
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
    setForgotStep('email');
    setForgotModalVisible(true);
  };

  const handleSendResetCode = async () => {
    const trimmedEmail = resetEmail.trim();
    if (!trimmedEmail) {
      setResetError('Please enter your email address');
      return;
    }
    setResetLoading(true);
    setResetError(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail);
      if (error) {
        setResetError(error.message);
      } else {
        setForgotStep('otp');
        setResendCountdown(60);
      }
    } catch (err: any) {
      setResetError(err.message || 'An error occurred. Please try again.');
    } finally {
      setResetLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    const trimmedOtp = resetOtp.trim();
    if (!trimmedOtp || trimmedOtp.length < 6) {
      setResetError('Please enter the verification code sent to your email');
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
        setResetError(error.message || 'Invalid or expired code. Please try again.');
      } else {
        setForgotStep('new_password');
      }
    } catch (err: any) {
      setResetError(err.message || 'Verification failed. Please check the code.');
    } finally {
      setResetLoading(false);
    }
  };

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

  const handleCodeChange = async (val: string) => {
    const normalized = val.toUpperCase().replace(/\s+/g, '-');
    setAccessCodeInput(normalized);
    setAccessCodeError(null);

    if (normalized.length >= 3) {
      const res = await validateCohortAccessCode(normalized);
      if (res.valid && res.cohort) {
        setAccessCodeMatchedCohort(res.cohort);
      } else {
        setAccessCodeMatchedCohort(null);
      }
    } else {
      setAccessCodeMatchedCohort(null);
    }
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
    setAuthLoading(true);
    if (!isLogin) {
      if (!fullName.trim() || !email.trim() || !password || !studentId.trim()) {
        Alert.alert('Missing Fields', 'Please fill in all required fields (Name, Email, Password, Student ID).');
        setAuthLoading(false);
        return;
      }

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
      setAuthLoading(false);
      
      if (error) {
        Alert.alert('Registration Failed', error.message);
        return;
      }

      // Step 1: Register complete. Sign out any auto-created session so user signs in explicitly
      try {
        await supabase.auth.signOut();
      } catch {}

      // Bring up the animated "You're Registered!" card with "Redirecting to login..."
      if (role === 'rep') {
        setApprovalState('pending');
      } else {
        setApprovalState('registered');
      }
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password
      });
      setAuthLoading(false);
      
      if (error) {
        Alert.alert('Sign In Failed', error.message);
        return;
      }

      // Step 2 & 3: Check if user has entered their class access code
      const currentUserId = data?.user?.id;
      const userMetaCohort = data?.user?.user_metadata?.cohort_code;
      const classJoined = data?.user?.user_metadata?.class_joined;

      // User has joined only if a valid class access code was applied
      const hasJoinedClass = !!(userMetaCohort || classJoined);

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
      <StatusBar barStyle="light-content" />
      {/* Background glow blobs */}
      <View style={styles.glowTop} />
      <View style={styles.glowBottom} />

      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>

          {/* ── LOGO + HEADER ── */}
          <View style={styles.topSection}>
            <View style={styles.logoWrap}>
              <View style={styles.logoGlow} />
              <View style={styles.logo}>
                <Image
                  source={require('../assets/App_Logo.png')}
                  style={styles.logoImage}
                  resizeMode="cover"
                />
              </View>
            </View>
            <Text style={styles.appName}>LECTA</Text>
            <Text style={styles.headline}>
              {isLogin ? 'Welcome back!' : 'Create account'}
            </Text>
            <Text style={styles.subtext}>
              {isLogin ? 'Sign in to your classroom' : 'Join your classroom today'}
            </Text>
          </View>

          {/* ── FORM CARD ── */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: ui.cardBg,
                borderTopWidth: isDark ? StyleSheet.hairlineWidth : 0,
                borderColor: ui.cardBorder,
              },
            ]}
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 32 }}
            >
              {/* Login / Register Toggle */}
              <View style={[styles.toggle, { backgroundColor: ui.toggleBg }]}>
                <TouchableOpacity
                  onPress={() => switchTab(true)}
                  style={[styles.toggleBtn, isLogin && styles.toggleBtnActive]}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.toggleText, { color: ui.toggleInactiveText }, isLogin && styles.toggleTextActive]}>Login</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => switchTab(false)}
                  style={[styles.toggleBtn, !isLogin && styles.toggleBtnActive]}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.toggleText, { color: ui.toggleInactiveText }, !isLogin && styles.toggleTextActive]}>Register</Text>
                </TouchableOpacity>
              </View>
              {/* Full Name — register only */}
              {!isLogin && (
                <View style={styles.inputWrap}>
                  <Text style={[styles.label, { color: ui.label }]}>Full Name</Text>
                  <View style={[styles.inputRow, { backgroundColor: ui.inputBg, borderColor: ui.inputBorder }]}>
                    <User size={18} color={ui.icon} />
                    <TextInput
                      style={[styles.input, { color: ui.inputText }]}
                      placeholder="Full Name"
                      placeholderTextColor={ui.placeholder}
                      keyboardAppearance={isDark ? 'dark' : 'light'}
                      value={fullName}
                      onChangeText={setFullName}
                    />
                  </View>
                </View>
              )}

              {/* Email */}
              <View style={styles.inputWrap}>
                <Text style={[styles.label, { color: ui.label }]}>Email Address</Text>
                <View style={[styles.inputRow, { backgroundColor: ui.inputBg, borderColor: ui.inputBorder }]}>
                  <Mail size={18} color={ui.icon} />
                  <TextInput
                    style={[styles.input, { color: ui.inputText }]}
                    placeholder="username@gmail.com"
                    placeholderTextColor={ui.placeholder}
                    keyboardAppearance={isDark ? 'dark' : 'light'}
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                </View>
              </View>

              {/* Password */}
              <View style={styles.inputWrap}>
                <Text style={[styles.label, { color: ui.label }]}>Password</Text>
                <View style={[styles.inputRow, { backgroundColor: ui.inputBg, borderColor: ui.inputBorder }]}>
                  <Lock size={18} color={ui.icon} />
                  <TextInput
                    style={[styles.input, { color: ui.inputText }]}
                    placeholder="••••••••"
                    placeholderTextColor={ui.placeholder}
                    keyboardAppearance={isDark ? 'dark' : 'light'}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                  />
                  <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={{ padding: 4 }}>
                    {showPassword
                      ? <EyeOff size={18} color={ui.icon} />
                      : <Eye size={18} color={ui.icon} />
                    }
                  </TouchableOpacity>
                </View>
              </View>

              {/* Phone — register only */}
              {!isLogin && (
                <View style={styles.inputWrap}>
                  <Text style={[styles.label, { color: ui.label }]}>Phone Number</Text>
                  <View style={[styles.inputRow, { backgroundColor: ui.inputBg, borderColor: ui.inputBorder }]}>
                    <Phone size={18} color={ui.icon} />
                    <TextInput
                      style={[styles.input, { color: ui.inputText }]}
                      placeholder="+233 55 533 1234"
                      placeholderTextColor={ui.placeholder}
                      keyboardAppearance={isDark ? 'dark' : 'light'}
                      keyboardType="phone-pad"
                      value={phone}
                      onChangeText={setPhone}
                    />
                  </View>
                </View>
              )}

              {/* Student ID — register only */}
              {!isLogin && (
                <View style={styles.inputWrap}>
                  <Text style={[styles.label, { color: ui.label }]}>Student ID</Text>
                  <View style={[styles.inputRow, { backgroundColor: ui.inputBg, borderColor: ui.inputBorder }]}>
                    <User size={18} color={ui.icon} />
                    <TextInput
                      style={[styles.input, { color: ui.inputText }]}
                      placeholder="e.g. 2026/LAW/089 or ENG/22/045"
                      placeholderTextColor={ui.placeholder}
                      keyboardAppearance={isDark ? 'dark' : 'light'}
                      value={studentId}
                      onChangeText={setStudentId}
                    />
                  </View>
                </View>
              )}

              {/* Group Selection — register only */}
              {!isLogin && (
                <View style={styles.inputWrap}>
                  <Text style={[styles.label, { color: ui.label }]}>Class Group</Text>
                  <View style={{ flexDirection: 'row', gap: 12, marginTop: 4 }}>
                    <TouchableOpacity
                      style={[
                        styles.groupOption,
                        { backgroundColor: ui.groupBg, borderColor: ui.groupBorder },
                        group === 'Group 1' && { backgroundColor: ui.groupActiveBg, borderColor: ui.groupActiveBorder },
                      ]}
                      activeOpacity={0.8}
                      onPress={() => setGroup('Group 1')}
                    >
                      <Text style={[
                        styles.groupOptionText,
                        { color: ui.groupText },
                        group === 'Group 1' && { color: ui.groupActiveText },
                      ]}>Group 1</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.groupOption,
                        { backgroundColor: ui.groupBg, borderColor: ui.groupBorder },
                        group === 'Group 2' && { backgroundColor: ui.groupActiveBg, borderColor: ui.groupActiveBorder },
                      ]}
                      activeOpacity={0.8}
                      onPress={() => setGroup('Group 2')}
                    >
                      <Text style={[
                        styles.groupOptionText,
                        { color: ui.groupText },
                        group === 'Group 2' && { color: ui.groupActiveText },
                      ]}>Group 2</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}



              {/* Forgot password — login only */}
              {isLogin && (
                <TouchableOpacity
                  style={{ alignSelf: 'flex-end', marginBottom: 24 }}
                  onPress={openForgotPassword}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.forgotText, { color: ui.link }]}>Forgot password?</Text>
                </TouchableOpacity>
              )}

              {/* Submit */}
              <TouchableOpacity 
                style={[styles.submitBtn, authLoading && { opacity: 0.7 }]} 
                activeOpacity={0.85} 
                onPress={handleAuth}
                disabled={authLoading}
              >
                <Text style={styles.submitText}>
                  {authLoading ? 'Please wait...' : (isLogin ? 'Sign In' : 'Create Account')}
                </Text>
              </TouchableOpacity>

            </ScrollView>
          </View>

        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* ── COURSE REP APPROVAL MODAL ── */}
      <Modal visible={approvalState !== 'idle'} transparent animationType="none">
        <View style={styles.modalOverlay}>
          <Animated.View
            style={[
              styles.approvalCard,
              {
                backgroundColor: ui.modalCardBg,
                borderColor: ui.modalCardBorder,
                borderWidth: isDark ? 1 : 0,
                opacity: fadeAnim,
                transform: [{ scale: scaleAnim }],
              },
            ]}
          >
            {approvalState === 'pending' ? (
              <>
                <View style={[styles.approvalIconWrap, { backgroundColor: ui.modalIconWrapBg, borderColor: ui.modalIconWrapBorder }]}>
                  <Clock size={44} color="#f59e0b" strokeWidth={1.8} />
                </View>
                <Text style={[styles.approvalTitle, { color: ui.modalTitle }]}>Awaiting Approval</Text>
                <Text style={[styles.approvalSub, { color: ui.modalSub }]}>
                  Your Course Rep account request has been submitted and is pending admin review.
                </Text>
                <View style={styles.dotRow}>
                  <PulsingDot delay={0} />
                  <PulsingDot delay={200} />
                  <PulsingDot delay={400} />
                </View>
              </>
            ) : approvalState === 'approved' ? (
              <>
                <Animated.View
                  style={[styles.approvalIconWrap, { backgroundColor: ui.modalIconWrapBg, borderColor: ui.modalIconWrapBorder, transform: [{ scale: checkScale }] }]}
                >
                  <CheckCircle2 size={50} color="#10b981" strokeWidth={1.8} />
                </Animated.View>
                <Text style={[styles.approvalTitle, { color: '#10b981' }]}>Approved! 🎉</Text>
                <Text style={[styles.approvalSub, { color: ui.modalSub }]}>
                  Your Course Rep account has been verified. You can now log in with your credentials.
                </Text>
                <View style={styles.approvedBadge}>
                  <ShieldCheck size={14} color="#ffffff" />
                  <Text style={styles.approvedBadgeText}>Course Representative Verified</Text>
                </View>
              </>
            ) : (
              /* ── STUDENT REGISTERED ── */
              <>
                <Animated.View
                  style={[
                    styles.approvalIconWrap,
                    isDark ? { backgroundColor: '#312e81', borderColor: '#4338ca' } : styles.registeredIconWrap,
                    { transform: [{ scale: checkScale }] },
                  ]}
                >
                  <PartyPopper size={46} color="#6366f1" strokeWidth={1.8} />
                </Animated.View>
                <Text style={[styles.approvalTitle, { color: isDark ? '#818cf8' : '#4f46e5' }]}>
                  You're Registered! 🎊
                </Text>
                <Text style={[styles.approvalSub, { color: ui.modalSub }]}>
                  Your account has been created successfully. You'll be taken to the login page in a moment.
                </Text>
                <View style={styles.registeredBadge}>
                  <CheckCircle2 size={14} color="#ffffff" />
                  <Text style={styles.approvedBadgeText}>Account Created Successfully</Text>
                </View>
                <Text style={[styles.redirectHint, { color: ui.modalSub }]}>Redirecting to login…</Text>
              </>
            )}
          </Animated.View>
        </View>
      </Modal>

      {/* ── FORGOT PASSWORD MODAL (3-STEP RECOVERY) ── */}
      <Modal visible={forgotModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View
            style={[
              styles.forgotCard,
              {
                backgroundColor: ui.modalCardBg,
                borderColor: ui.modalCardBorder,
                borderWidth: isDark ? 1 : 0,
              },
            ]}
          >
            {/* Header / Nav */}
            <View style={styles.forgotHeader}>
              {forgotStep !== 'email' && forgotStep !== 'success' ? (
                <TouchableOpacity
                  onPress={() => {
                    setResetError(null);
                    if (forgotStep === 'otp') setForgotStep('email');
                    if (forgotStep === 'new_password') setForgotStep('otp');
                  }}
                  style={[styles.modalNavBtn, { backgroundColor: ui.navBtnBg }]}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <ArrowLeft size={20} color={ui.icon} />
                </TouchableOpacity>
              ) : (
                <View style={{ width: 32 }} />
              )}

              <View style={[styles.stepBadge, { backgroundColor: ui.stepBadgeBg, borderColor: ui.stepBadgeBorder }]}>
                <Text style={[styles.stepBadgeText, { color: ui.stepBadgeText }]}>
                  {forgotStep === 'email'
                    ? 'Step 1 of 3'
                    : forgotStep === 'otp'
                    ? 'Step 2 of 3'
                    : forgotStep === 'new_password'
                    ? 'Step 3 of 3'
                    : 'Completed'}
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => setForgotModalVisible(false)}
                style={[styles.modalNavBtn, { backgroundColor: ui.navBtnBg }]}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={20} color={ui.icon} />
              </TouchableOpacity>
            </View>

            {/* Error Banner */}
            {resetError && (
              <View style={[styles.errorBanner, { backgroundColor: ui.errorBg, borderColor: ui.errorBorder }]}>
                <AlertCircle size={16} color={ui.errorText} style={{ marginRight: 6 }} />
                <Text style={[styles.errorBannerText, { color: ui.errorText }]}>{resetError}</Text>
              </View>
            )}

            {/* STEP 1: Enter Email */}
            {forgotStep === 'email' && (
              <View style={{ width: '100%' }}>
                <View style={[styles.stepIconWrap, { backgroundColor: ui.stepIconBg, borderColor: ui.stepIconBorder }]}>
                  <KeyRound size={28} color={ui.link} />
                </View>
                <Text style={[styles.forgotTitle, { color: ui.modalTitle }]}>Forgot Password?</Text>
                <Text style={[styles.forgotSubtitle, { color: ui.modalSub }]}>
                  Enter the email associated with your account and we'll send you a 6-digit recovery code.
                </Text>

                <View style={[styles.inputRow, { backgroundColor: ui.inputBg, borderColor: ui.inputBorder, marginTop: 12, marginBottom: 20 }]}>
                  <Mail size={18} color={ui.icon} />
                  <TextInput
                    style={[styles.input, { color: ui.inputText }]}
                    placeholder="name@gmail.com"
                    placeholderTextColor={ui.placeholder}
                    keyboardAppearance={isDark ? 'dark' : 'light'}
                    value={resetEmail}
                    onChangeText={(txt) => {
                      setResetEmail(txt);
                      setResetError(null);
                    }}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoFocus
                  />
                </View>

                <TouchableOpacity
                  style={[styles.submitBtn, resetLoading && { opacity: 0.7 }]}
                  onPress={handleSendResetCode}
                  disabled={resetLoading}
                  activeOpacity={0.85}
                >
                  {resetLoading ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.submitText}>Send Reset Code</Text>
                  )}
                </TouchableOpacity>
              </View>
            )}

            {/* STEP 2: Enter OTP */}
            {forgotStep === 'otp' && (
              <View style={{ width: '100%' }}>
                <View style={[styles.stepIconWrap, { backgroundColor: ui.stepIconBg, borderColor: ui.stepIconBorder }]}>
                  <Mail size={28} color={ui.link} />
                </View>
                <Text style={[styles.forgotTitle, { color: ui.modalTitle }]}>Enter Recovery Code</Text>
                <Text style={[styles.forgotSubtitle, { color: ui.modalSub }]}>
                  We sent a verification code to <Text style={{ fontWeight: '700', color: ui.modalTitle }}>{resetEmail}</Text>. Enter the code below:
                </Text>

                <View style={[styles.inputRow, styles.otpInputRow, { backgroundColor: ui.otpRowBg, borderColor: ui.inputBorder, marginTop: 16, marginBottom: 16 }]}>
                  <TextInput
                    style={[styles.otpInput, { color: ui.link }]}
                    placeholder="••••••••"
                    placeholderTextColor={ui.placeholder}
                    keyboardAppearance={isDark ? 'dark' : 'light'}
                    value={resetOtp}
                    onChangeText={(txt) => {
                      setResetOtp(txt.replace(/[^0-9]/g, '').slice(0, 8));
                      setResetError(null);
                    }}
                    keyboardType="number-pad"
                    maxLength={8}
                    autoFocus
                  />
                </View>

                <TouchableOpacity
                  style={[styles.submitBtn, resetLoading && { opacity: 0.7 }]}
                  onPress={handleVerifyOtp}
                  disabled={resetLoading}
                  activeOpacity={0.85}
                >
                  {resetLoading ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.submitText}>Verify Code</Text>
                  )}
                </TouchableOpacity>

                <View style={styles.resendRow}>
                  <Text style={[styles.resendText, { color: ui.modalSub }]}>Didn't receive the code? </Text>
                  {resendCountdown > 0 ? (
                    <Text style={[styles.resendCountdownText, { color: ui.placeholder }]}>Resend in {resendCountdown}s</Text>
                  ) : (
                    <TouchableOpacity onPress={handleSendResetCode} disabled={resetLoading}>
                      <Text style={[styles.resendBtnText, { color: ui.link }]}>Resend Code</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            )}

            {/* STEP 3: Create New Password */}
            {forgotStep === 'new_password' && (
              <View style={{ width: '100%' }}>
                <View style={[styles.stepIconWrap, { backgroundColor: ui.stepIconBg, borderColor: ui.stepIconBorder }]}>
                  <Lock size={28} color={ui.link} />
                </View>
                <Text style={[styles.forgotTitle, { color: ui.modalTitle }]}>New Password</Text>
                <Text style={[styles.forgotSubtitle, { color: ui.modalSub }]}>
                  Create a strong password that is at least 6 characters long.
                </Text>

                <View style={[styles.inputRow, { backgroundColor: ui.inputBg, borderColor: ui.inputBorder, marginTop: 14, marginBottom: 12 }]}>
                  <Lock size={18} color={ui.icon} />
                  <TextInput
                    style={[styles.input, { color: ui.inputText }]}
                    placeholder="New password (min 6 chars)"
                    placeholderTextColor={ui.placeholder}
                    keyboardAppearance={isDark ? 'dark' : 'light'}
                    value={newPassword}
                    onChangeText={(txt) => {
                      setNewPassword(txt);
                      setResetError(null);
                    }}
                    secureTextEntry={!showNewPassword}
                    autoFocus
                  />
                  <TouchableOpacity onPress={() => setShowNewPassword(!showNewPassword)} style={{ padding: 4 }}>
                    {showNewPassword ? <EyeOff size={18} color={ui.icon} /> : <Eye size={18} color={ui.icon} />}
                  </TouchableOpacity>
                </View>

                <View style={[styles.inputRow, { backgroundColor: ui.inputBg, borderColor: ui.inputBorder, marginBottom: 20 }]}>
                  <Lock size={18} color={ui.icon} />
                  <TextInput
                    style={[styles.input, { color: ui.inputText }]}
                    placeholder="Confirm new password"
                    placeholderTextColor={ui.placeholder}
                    keyboardAppearance={isDark ? 'dark' : 'light'}
                    value={confirmPassword}
                    onChangeText={(txt) => {
                      setConfirmPassword(txt);
                      setResetError(null);
                    }}
                    secureTextEntry={!showConfirmPassword}
                  />
                  <TouchableOpacity onPress={() => setShowConfirmPassword(!showConfirmPassword)} style={{ padding: 4 }}>
                    {showConfirmPassword ? <EyeOff size={18} color={ui.icon} /> : <Eye size={18} color={ui.icon} />}
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={[styles.submitBtn, resetLoading && { opacity: 0.7 }]}
                  onPress={handleUpdatePassword}
                  disabled={resetLoading}
                  activeOpacity={0.85}
                >
                  {resetLoading ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.submitText}>Save New Password</Text>
                  )}
                </TouchableOpacity>
              </View>
            )}

            {/* STEP 4: Success */}
            {forgotStep === 'success' && (
              <View style={{ width: '100%', alignItems: 'center' }}>
                <View style={[styles.stepIconWrap, { backgroundColor: isDark ? '#14532d45' : '#f0fdf4', borderColor: isDark ? '#16a34a' : '#bbf7d0' }]}>
                  <CheckCircle2 size={36} color={isDark ? '#4ade80' : '#16a34a'} strokeWidth={2} />
                </View>
                <Text style={[styles.forgotTitle, { color: isDark ? '#4ade80' : '#16a34a' }]}>Password Reset!</Text>
                <Text style={[styles.forgotSubtitle, { color: ui.modalSub }]}>
                  Your password has been successfully updated. You can now log in with your new credentials.
                </Text>

                <TouchableOpacity
                  style={[styles.submitBtn, { width: '100%', marginTop: 8 }]}
                  onPress={() => {
                    setForgotModalVisible(false);
                    setEmail(resetEmail);
                    setPassword('');
                  }}
                  activeOpacity={0.85}
                >
                  <Text style={styles.submitText}>Back to Sign In</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── CLASS ACCESS CODE REQUIRED MODAL ── */}
      <Modal visible={accessCodeModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View
            style={[
              styles.forgotCard,
              {
                backgroundColor: ui.modalCardBg,
                borderColor: ui.modalCardBorder,
                borderWidth: isDark ? 1 : 0,
              },
            ]}
          >
            {/* Header */}
            <View style={{ width: '100%', alignItems: 'center' }}>
              <View style={[styles.stepIconWrap, { backgroundColor: isDark ? '#1e3a8a35' : '#eff6ff', borderColor: isDark ? '#3b82f660' : '#bfdbfe' }]}>
                <GraduationCap size={30} color="#3b82f6" />
              </View>

              <Text style={[styles.forgotTitle, { color: ui.modalTitle }]}>Class Access Code</Text>
              <Text style={[styles.forgotSubtitle, { color: ui.modalSub, marginTop: 4 }]}>
                An invitation code from your Course Rep or Department Administrator is required to access your programme's classroom.
              </Text>
            </View>

            {/* Error Message */}
            {accessCodeError && (
              <View style={[styles.errorBanner, { backgroundColor: ui.errorBg, borderColor: ui.errorBorder, width: '100%', marginVertical: 8 }]}>
                <AlertCircle size={16} color={ui.errorText} style={{ marginRight: 6 }} />
                <Text style={[styles.errorBannerText, { color: ui.errorText }]}>{accessCodeError}</Text>
              </View>
            )}

            {/* Success State */}
            {accessSuccess ? (
              <View style={{ width: '100%', alignItems: 'center', marginVertical: 14 }}>
                <View style={[styles.stepIconWrap, { backgroundColor: isDark ? '#14532d45' : '#f0fdf4', borderColor: isDark ? '#16a34a' : '#bbf7d0' }]}>
                  <CheckCircle2 size={36} color="#16a34a" />
                </View>
                <Text style={{ fontSize: 18, fontWeight: '700', color: isDark ? '#4ade80' : '#16a34a', marginTop: 8 }}>
                  Access Granted!
                </Text>
                <Text style={{ fontSize: 13, color: ui.modalSub, textAlign: 'center', marginTop: 4 }}>
                  Joined {accessCodeMatchedCohort?.programmeName || 'Classroom'} ({accessCodeMatchedCohort?.yearLevel || 'Active'}). Syncing timetable...
                </Text>
                <ActivityIndicator size="small" color="#16a34a" style={{ marginTop: 14 }} />
              </View>
            ) : (
              <>
                {/* Code Input */}
                <View style={[styles.inputRow, { backgroundColor: ui.inputBg, borderColor: accessCodeMatchedCohort ? '#10b981' : ui.inputBorder, marginTop: 12, marginBottom: 8, width: '100%' }]}>
                  <KeyRound size={18} color={accessCodeMatchedCohort ? '#10b981' : ui.icon} />
                  <TextInput
                    style={[styles.input, { color: ui.inputText, fontWeight: '700', letterSpacing: 1.5 }]}
                    placeholder="e.g. LAW-300 or ENG-200"
                    placeholderTextColor={ui.placeholder}
                    keyboardAppearance={isDark ? 'dark' : 'light'}
                    value={accessCodeInput}
                    onChangeText={handleCodeChange}
                    autoCapitalize="characters"
                    autoCorrect={false}
                  />
                  {accessCodeMatchedCohort && (
                    <CheckCircle2 size={18} color="#10b981" />
                  )}
                </View>

                {/* Matched Cohort Preview Badge */}
                {accessCodeMatchedCohort && (
                  <View style={[styles.cohortPreviewBadge, { backgroundColor: isDark ? '#064e3b35' : '#ecfdf5', borderColor: '#10b98140' }]}>
                    <Sparkles size={14} color="#10b981" />
                    <Text style={{ color: isDark ? '#6ee7b7' : '#047857', fontSize: 12, fontWeight: '700' }}>
                      {accessCodeMatchedCohort.programmeName} • {accessCodeMatchedCohort.yearLevel}
                    </Text>
                  </View>
                )}

                {/* Quick Sample Programme Chips */}
                <Text style={{ fontSize: 11, fontWeight: '700', color: ui.modalSub, alignSelf: 'flex-start', marginTop: 10, marginBottom: 6, letterSpacing: 0.5 }}>
                  SAMPLE PROGRAMME CODES:
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 38, marginBottom: 16 }}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {['LAW-300', 'ENG-200', 'MED-400', 'CS-300', 'NUR-200', 'LECTA-2026'].map((sampleCode) => (
                      <TouchableOpacity
                        key={sampleCode}
                        style={[
                          styles.sampleCodeChip,
                          {
                            backgroundColor: accessCodeInput === sampleCode ? '#2563eb' : (isDark ? '#27272a' : '#f1f5f9'),
                            borderColor: accessCodeInput === sampleCode ? '#2563eb' : (isDark ? '#3f3f46' : '#e2e8f0'),
                          },
                        ]}
                        onPress={() => handleCodeChange(sampleCode)}
                      >
                        <Text
                          style={[
                            styles.sampleCodeChipText,
                            { color: accessCodeInput === sampleCode ? '#ffffff' : (isDark ? '#e4e4e7' : '#475569') },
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
                  style={[styles.submitBtn, { width: '100%' }, accessCodeLoading && { opacity: 0.7 }]}
                  onPress={handleVerifyAccessCode}
                  disabled={accessCodeLoading}
                  activeOpacity={0.85}
                >
                  {accessCodeLoading ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.submitText}>Verify & Enter App</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={{ marginTop: 14, padding: 6 }}
                  onPress={async () => {
                    setAccessCodeModalVisible(false);
                    try {
                      await supabase.auth.signOut();
                    } catch {}
                    switchTab(true);
                  }}
                >
                  <Text style={{ color: ui.modalSub, fontSize: 12, textAlign: 'center' }}>
                    Need to sign in with another account? Log Out
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

// Small pulsing dot component for the pending animation
function PulsingDot({ delay }: { delay: number }) {
  const anim = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(anim, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0.3, duration: 500, useNativeDriver: true }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, []);

  return (
    <Animated.View style={[styles.dot, { opacity: anim }]} />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0a1628' },

  glowTop: {
    position: 'absolute', top: -60, left: '20%',
    width: 250, height: 220, borderRadius: 120,
    backgroundColor: '#0a1628', opacity: 0.25,
  },
  glowBottom: {
    position: 'absolute', bottom: 100, right: -40,
    width: 200, height: 200, borderRadius: 100,
    backgroundColor: '#7c3aed', opacity: 0.15,
  },

  topSection: { alignItems: 'center', paddingTop: 0, paddingBottom: 32 },
  logoWrap: { alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  logoGlow: { position: 'absolute', backgroundColor: '#3b82f6', opacity: 0.35 },
  logo: {
    width: 72,
    height: 72,
    borderRadius: 20,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#3b82f6',
    backgroundColor: '#1d4ed8',
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  appName: { fontSize: 17, fontWeight: '700', color: '#60a5fa', letterSpacing: 3, marginBottom: 5 },
  headline: { fontSize: 30, fontWeight: '800', color: '#ffffff', marginBottom: 15, marginTop: 15 },
  subtext: { fontSize: 14, color: '#7fa0c0', fontWeight: '500' },

  card: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 36,
    borderTopRightRadius: 36,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    paddingHorizontal: 24,
    paddingTop: 32,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 10,
  },

  toggle: {
    flexDirection: 'row', backgroundColor: '#f0f4ff',
    borderRadius: 999, padding: 5, marginBottom: 24,
  },
  toggleBtn: { flex: 1, paddingVertical: 11, borderRadius: 999, alignItems: 'center' },
  toggleBtnActive: {
    backgroundColor: '#1d4ed8',
    shadowColor: '#1d4ed8', shadowOpacity: 0.3, shadowRadius: 8, elevation: 4,
  },
  toggleText: { fontWeight: '700', fontSize: 15, color: '#94a3b8' },
  toggleTextActive: { color: '#ffffff' },

  inputWrap: { marginBottom: 16 },
  label: { fontSize: 13, fontWeight: '600', color: '#374151', marginBottom: 8, marginLeft: 4 },
  inputRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#f8faff',
    borderWidth: 1.5, borderColor: '#dde5f0',
    borderRadius: 14,
    paddingHorizontal: 16, paddingVertical: 15,
    minHeight: 56,
  },
  input: { flex: 1, marginLeft: 12, fontSize: 16, color: '#0f172a', height: 24 },

  forgotText: { color: '#1d4ed8', fontWeight: '700', fontSize: 14 },

  submitBtn: {
    backgroundColor: '#1d4ed8',
    borderRadius: 999, paddingVertical: 18,
    alignItems: 'center', marginBottom: 24,
    shadowColor: '#1d4ed8',
    shadowOpacity: 0.4, shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  submitText: { color: '#ffffff', fontWeight: '800', fontSize: 17, letterSpacing: 0.5 },

  // Approval Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  approvalCard: {
    backgroundColor: '#ffffff',
    borderRadius: 28,
    padding: 32,
    alignItems: 'center',
    width: '100%',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 30,
    elevation: 20,
  },
  approvalIconWrap: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: '#f8fafc',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0f172a',
    marginTop: 20,
    marginBottom: 8,
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: 15,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 22,
    paddingHorizontal: 10,
  },
  groupOption: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    backgroundColor: '#f8fafc',
    alignItems: 'center',
  },
  groupOptionActive: {
    borderColor: '#2563eb',
    backgroundColor: '#eff6ff',
  },
  groupOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748b',
  },
  groupOptionTextActive: {
    color: '#2563eb',
  },
  approvalTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0f172a',
    marginBottom: 10,
    textAlign: 'center',
  },
  approvalSub: {
    fontSize: 14,
    color: '#64748b',
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 24,
  },
  dotRow: { flexDirection: 'row', gap: 8 },
  dot: {
    width: 10, height: 10, borderRadius: 5,
    backgroundColor: '#f59e0b',
  },
  approvedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#10b981',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  approvedBadgeText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
  },
  registeredIconWrap: {
    backgroundColor: '#f0f0ff',
    borderColor: '#c7d2fe',
  },
  registeredBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#6366f1',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    marginBottom: 14,
  },
  redirectHint: {
    fontSize: 12,
    color: '#94a3b8',
    fontWeight: '500',
  },

  /* Forgot Password Modal Styles */
  forgotCard: {
    backgroundColor: '#ffffff',
    borderRadius: 28,
    padding: 24,
    alignItems: 'center',
    width: '100%',
    maxWidth: 420,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 30,
    elevation: 20,
  },
  forgotHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 16,
  },
  modalNavBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f1f5f9',
  },
  stepBadge: {
    backgroundColor: '#eff6ff',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#bfdbfe',
  },
  stepBadgeText: {
    color: '#1d4ed8',
    fontSize: 12,
    fontWeight: '700',
  },
  stepIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#eff6ff',
    borderWidth: 1.5,
    borderColor: '#bfdbfe',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 16,
  },
  forgotTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0f172a',
    textAlign: 'center',
    marginBottom: 8,
  },
  forgotSubtitle: {
    fontSize: 14,
    color: '#64748b',
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 10,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fef2f2',
    borderColor: '#fecaca',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    width: '100%',
    marginBottom: 16,
  },
  errorBannerText: {
    color: '#dc2626',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  otpInputRow: {
    justifyContent: 'center',
    paddingHorizontal: 0,
    backgroundColor: '#f8fafc',
  },
  otpInput: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 6,
    color: '#1d4ed8',
    textAlign: 'center',
    width: '100%',
  },
  resendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -8,
    marginBottom: 8,
  },
  resendText: {
    fontSize: 13,
    color: '#64748b',
  },
  resendCountdownText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#94a3b8',
  },
  resendBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1d4ed8',
  },
  cohortPreviewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    alignSelf: 'stretch',
    marginBottom: 10,
  },
  sampleCodeChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  sampleCodeChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
