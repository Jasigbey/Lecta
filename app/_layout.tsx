import '../lib/ignore-warnings'; // must stay first so it is active before other modules load
import '../global.css';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Stack, router, usePathname } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { recordTouch } from '../lib/touch-origin';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider, useTheme } from '../context/ThemeContext';
import { TourProvider } from '../context/TourContext';
import { TourOverlay } from '../components/tour/TourOverlay';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { registerForPushNotificationsAsync } from '../lib/notifications';
import { notificationsGranted } from '../lib/first-run';
import { ErrorBoundary } from '../components/common/ErrorBoundary';
import { HelixDotsLoader } from '../components/common/HelixDotsLoader';
import { AppLaunchAnimation } from '../components/common/AppLaunchAnimation';
import { ToastHost } from '../components/common/ToastHost';
import { OfflineBanner } from '../components/common/OfflineBanner';
import { EdgeSwipeBack } from '../components/common/EdgeSwipeBack';
import { ConfigErrorScreen } from '../components/common/ConfigErrorScreen';
import { isSupabaseConfigured, sentryDsn } from '../lib/config';
import { initMonitoring, Sentry } from '../lib/logger';

initMonitoring();

// Keep the splash screen visible while assets & initial state load
SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 3,      // data stays fresh for 3 minutes (instant tab switching)
      gcTime: 1000 * 60 * 20,        // keep unused data in cache for 20 minutes
      retry: 1,                        // retry once on failure
      refetchOnWindowFocus: false,     // don't refetch on app focus (mobile)
      refetchOnReconnect: true,
    },
  },
});

function AuthRouteObserver() {
  const { isAuthenticated, isLoading } = useAuth();
  const pathname = usePathname();
  const wasAuthenticatedRef = useRef(false);

  useEffect(() => {
    if (isLoading) return;
    if (isAuthenticated) {
      wasAuthenticatedRef.current = true;
      return;
    }
    if (wasAuthenticatedRef.current) {
      wasAuthenticatedRef.current = false;
      queryClient.clear();
      if (pathname !== '/login' && pathname !== '/') {
        router.replace('/login');
      }
    }
  }, [isAuthenticated, isLoading, pathname]);

  return null;
}

function SignOutLoaderOverlay() {
  const { isSigningOut, clearSigningOut } = useAuth();
  const { colors, isDarkMode } = useTheme();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (!isSigningOut) {
      opacity.value = 1;
      return;
    }

    opacity.value = 1;
    const timer = setTimeout(() => {
      opacity.value = withTiming(0, { duration: 340 }, (finished) => {
        if (finished) {
          runOnJS(clearSigningOut)();
        }
      });
    }, 6000);

    return () => clearTimeout(timer);
  }, [isSigningOut, opacity, clearSigningOut]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  if (!isSigningOut) return null;

  return (
    <Animated.View
      pointerEvents="auto"
      style={[
        styles.signOutOverlay,
        { backgroundColor: colors.background },
        animatedStyle,
      ]}
    >
      <HelixDotsLoader
        size="lg"
        color={colors.primary}
        secondaryColor={colors.accent}
        label="Signing out..."
        labelColor={colors.textSecondary}
      />
    </Animated.View>
  );
}

function NotificationObserver() {
  const { user } = useAuth();

  useEffect(() => {
    // Register for push only once permission exists; first-time users are asked
    // on the /permissions explainer screen instead of a cold system prompt.
    notificationsGranted().then((granted) => {
      if (granted) registerForPushNotificationsAsync(user?.id);
    });

    // Handle user tapping on a native system notification banner
    const responseSubscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data;
      if (data?.targetRoute) {
        router.push(data.targetRoute as any);
      } else {
        router.push('/notifications');
      }
    });

    return () => {
      responseSubscription.remove();
    };
  }, [user]);

  return null;
}

function Layout() {
  const [showLaunchAnimation, setShowLaunchAnimation] = useState(true);

  useEffect(() => {
    // Hide native splash screen right away so the animated launch sequence takes over smoothly
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  const handleLaunchFinish = useCallback(() => {
    setShowLaunchAnimation(false);
  }, []);

  if (!isSupabaseConfigured) return <ConfigErrorScreen />;

  return (
    <GestureHandlerRootView
      style={{ flex: 1 }}
      // Remember every touch point (capture phase, never claims the touch) so
      // popups can expand out of the button that opened them.
      onStartShouldSetResponderCapture={(e) => {
        recordTouch(e.nativeEvent.pageX, e.nativeEvent.pageY);
        return false;
      }}
    >
    <QueryClientProvider client={queryClient}>
    <SafeAreaProvider>
      <AuthProvider>
        <ThemeProvider>
        <TourProvider>
          <AuthRouteObserver />
          <NotificationObserver />
          <ErrorBoundary>
            <Stack screenOptions={{ gestureEnabled: true, fullScreenGestureEnabled: true }}>
              <Stack.Screen name="index" options={{ headerShown: false }} />
              <Stack.Screen name="login" options={{ headerShown: false }} />
              <Stack.Screen name="signup" options={{ headerShown: false, animation: 'slide_from_right' }} />
              <Stack.Screen name="ai-helper" options={{ headerShown: false }} />
              <Stack.Screen name="chat-detail" options={{ headerShown: false, fullScreenGestureEnabled: false }} />
              <Stack.Screen name="notifications" options={{ headerShown: false }} />
              <Stack.Screen name="documents" options={{ headerShown: false }} />
              <Stack.Screen name="document-reader" options={{ headerShown: false, animation: 'slide_from_right' }} />
              <Stack.Screen name="announcements" options={{ headerShown: false }} />
              <Stack.Screen name="create-announcement" options={{ headerShown: false }} />
              <Stack.Screen name="upload-material" options={{ headerShown: false }} />
              <Stack.Screen name="edit-timetable" options={{ headerShown: false }} />
              <Stack.Screen name="profile" options={{ headerShown: false }} />
              <Stack.Screen name="edit-profile" options={{ headerShown: false }} />
              <Stack.Screen name="change-password" options={{ headerShown: false }} />
              <Stack.Screen name="privacy-settings" options={{ headerShown: false }} />
              <Stack.Screen name="help-feedback" options={{ headerShown: false }} />
              <Stack.Screen name="news" options={{ headerShown: false, animation: 'slide_from_left' }} />
              <Stack.Screen name="create-group" options={{ headerShown: false }} />
              <Stack.Screen name="new-chat" options={{ headerShown: false }} />
              <Stack.Screen name="archived-chats" options={{ headerShown: false }} />
              <Stack.Screen name="legal" options={{ headerShown: false }} />
              <Stack.Screen name="about" options={{ headerShown: false }} />
              <Stack.Screen name="study" options={{ headerShown: false }} />
              <Stack.Screen name="study-session" options={{ headerShown: false, gestureEnabled: false, animation: 'slide_from_bottom' }} />
              <Stack.Screen name="leaderboard" options={{ headerShown: false }} />
              <Stack.Screen name="consent" options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }} />
              <Stack.Screen name="permissions" options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }} />
              <Stack.Screen name="search" options={{ headerShown: false, animation: 'fade' }} />
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            </Stack>
          </ErrorBoundary>
          <EdgeSwipeBack />
          <SignOutLoaderOverlay />
          <OfflineBanner />
          <ToastHost />
          <TourOverlay />
          {showLaunchAnimation && (
            <AppLaunchAnimation onFinish={handleLaunchFinish} />
          )}
        </TourProvider>
        </ThemeProvider>
      </AuthProvider>
    </SafeAreaProvider>
    </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  signOutOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 99999,
    elevation: 99999,
  },
});

export default sentryDsn ? Sentry.wrap(Layout) : Layout;
