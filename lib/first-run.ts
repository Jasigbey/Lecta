import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { safeStorage } from './storage';

/**
 * First-run flow after signing in:
 *   Terms & privacy consent  →  notification permission  →  welcome tutorial / tour
 * Each step is remembered on the device so it only appears once.
 */
/**
 * Length of the one-time codes Supabase emails (sign-up confirmation and
 * password reset). Must match Supabase → Authentication → Email → "Email OTP Length".
 */
export const EMAIL_CODE_LENGTH = 8;

export const TERMS_ACCEPTED_KEY = '@lecta_terms_accepted_v1';
export const PERMISSIONS_ASKED_KEY = '@lecta_permissions_asked_v1';

export async function hasAcceptedTerms() {
  return (await safeStorage.getItem(TERMS_ACCEPTED_KEY)) === '1';
}

export async function markTermsAccepted() {
  await safeStorage.setItem(TERMS_ACCEPTED_KEY, '1');
}

export async function markPermissionsAsked() {
  await safeStorage.setItem(PERMISSIONS_ASKED_KEY, '1');
}

/** True when the OS has never been asked (so our explainer screen is worth showing). */
export async function shouldAskForNotifications() {
  if (Platform.OS === 'web') return false;
  if ((await safeStorage.getItem(PERMISSIONS_ASKED_KEY)) === '1') return false;
  try {
    const { status, canAskAgain } = await Notifications.getPermissionsAsync();
    return status !== 'granted' && canAskAgain !== false;
  } catch {
    return false;
  }
}

export async function notificationsGranted() {
  if (Platform.OS === 'web') return false;
  try {
    const { status } = await Notifications.getPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

/** The next first-run screen to show, or null when the user is all set. */
export async function getNextFirstRunRoute(): Promise<'/consent' | '/permissions' | null> {
  if (!(await hasAcceptedTerms())) return '/consent';
  if (await shouldAskForNotifications()) return '/permissions';
  return null;
}
