import { Platform, Linking, Alert } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { log } from '../lib/logger';
import { toast } from '../lib/toast';

/**
 * Robustly opens any web or app link.
 * - Formats incomplete URLs (e.g. "google.com" -> "https://google.com").
 * - Opens web links (http/https) in-app via WebBrowser sheet for a seamless experience.
 * - Handles email (mailto:), phone (tel:), whatsapp:, and other custom protocols via Linking.
 * - Graceful fallback to system browser if WebBrowser is unavailable.
 */
export async function openLink(rawUrl: string): Promise<boolean> {
  if (!rawUrl || typeof rawUrl !== 'string') return false;

  let url = rawUrl.trim();
  if (!url) return false;

  // If URL has no scheme, detect if it looks like a web address and prepend https://
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url)) {
    url = `https://${url}`;
  }

  const isHttpOrHttps = url.startsWith('http://') || url.startsWith('https://');

  try {
    if (Platform.OS === 'web') {
      window.open(url, '_blank', 'noopener,noreferrer');
      return true;
    }

    if (isHttpOrHttps) {
      // Use in-app WebBrowser sheet so the user doesn't get kicked out of the app
      try {
        await WebBrowser.openBrowserAsync(url, {
          presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
          controlsColor: '#171717',
          toolbarColor: '#ffffff',
          enableBarCollapsing: true,
          showTitle: true,
        });
        return true;
      } catch (wbErr) {
        log.warn('WebBrowser open error, falling back to Linking:', wbErr);
      }
    }

    // Direct system link handler (mailto:, tel:, or fallback for web)
    const canOpen = await Linking.canOpenURL(url).catch(() => false);
    if (canOpen) {
      await Linking.openURL(url);
      return true;
    } else if (isHttpOrHttps) {
      // On some Android builds canOpenURL returns false for http, but openURL succeeds
      await Linking.openURL(url);
      return true;
    } else {
      toast.fromAlert('Cannot Open Link', `No compatible app found to open this link: ${url}`);
      return false;
    }
  } catch (err: any) {
    log.error('Error opening link:', err);
    toast.fromAlert('Error', `Could not open link: ${url}`);
    return false;
  }
}
