import '../global.css';
import React, { useEffect } from 'react';
import { Stack, router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '../context/ThemeContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { registerForPushNotificationsAsync } from '../lib/notifications';
import { ErrorBoundary } from '../components/common/ErrorBoundary';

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

function NotificationObserver() {
  const { user } = useAuth();

  useEffect(() => {
    // Request permission & setup Android notification channel
    registerForPushNotificationsAsync(user?.id);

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

export default function Layout() {
  useEffect(() => {
    // Hide native splash screen once initial app tree mounts
    const timer = setTimeout(() => {
      SplashScreen.hideAsync().catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <QueryClientProvider client={queryClient}>
    <SafeAreaProvider>
      <AuthProvider>
        <ThemeProvider>
          <NotificationObserver />
          <ErrorBoundary>
            <Stack>
              <Stack.Screen name="index" options={{ headerShown: false }} />
              <Stack.Screen name="login" options={{ headerShown: false }} />
              <Stack.Screen name="ai-helper" options={{ headerShown: false }} />
              <Stack.Screen name="chat-detail" options={{ headerShown: false }} />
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
              <Stack.Screen name="daily-focus" options={{ headerShown: false }} />
              <Stack.Screen name="news" options={{ headerShown: false, animation: 'slide_from_left' }} />
              <Stack.Screen name="create-group" options={{ headerShown: false }} />
              <Stack.Screen name="new-chat" options={{ headerShown: false }} />
              <Stack.Screen name="archived-chats" options={{ headerShown: false }} />
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            </Stack>
          </ErrorBoundary>
        </ThemeProvider>
      </AuthProvider>
    </SafeAreaProvider>
    </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
