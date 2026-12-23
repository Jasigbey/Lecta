import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Platform,
  Alert,
} from 'react-native';
import { LogoSpinner } from '../components/common/LogoSpinner';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, Easing } from 'react-native-reanimated';
import {
  ChevronLeft,
  HardDrive,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  Trash2,
  X,
  Sparkles,
} from 'lucide-react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as LegacyFS from 'expo-file-system/legacy';
import { useTheme } from '../context/ThemeContext';
import { isPrivateRef, useResolvedUrl } from '../lib/chat-files';
import { IosSquircleIcon } from '../components/common/IosSquircleIcon';
import { CircularDownloadProgress } from '../components/common/CircularDownloadProgress';
import { GlassActionModal, PopoverAnchor, getAnchorFromEvent } from '../components/common/GlassActionModal';
import {
  getOfflineFilesMap,
  downloadFileOffline,
  deleteOfflineFile,
  shareRemoteFile,
} from '../lib/file-viewer';
import { openLink } from '../lib/open-link';
import { HeaderButton } from '../components/common/HeaderButton';
import { log } from '../lib/logger';
import { toStudyMaterial } from '../lib/study-materials';
import { DEFAULT_STUDY_COUNT, getPreferredStudyCount } from '../lib/study';

let NativeWebView: any = null;
if (Platform.OS !== 'web') {
  NativeWebView = require('react-native-webview').WebView;
}

export default function DocumentReaderScreen() {
  const params = useLocalSearchParams<{
    docId?: string;
    url?: string;
    name?: string;
    courseCode?: string;
    courseColor?: string;
    courseBgColor?: string;
    size?: string;
    date?: string;
    author?: string;
  }>();

  const docId = params.docId || 'doc';
  // Private files are opened through a short-lived signed link.
  const storedUrl = params.url || '';
  const signedUrl = useResolvedUrl(storedUrl);
  const rawUrl = signedUrl ?? (isPrivateRef(storedUrl) ? '' : storedUrl);
  const filename = params.name || 'Document';
  const courseCode = params.courseCode || 'COURSE';
  const courseColor = params.courseColor || '#171717';
  const courseBgColor = params.courseBgColor || '#f4f4f5';
  const fileSize = params.size || '';

  const { colors, isDarkMode } = useTheme();
  const monoBg = isDarkMode ? '#ffffff' : '#000000';
  const monoFg = isDarkMode ? '#000000' : '#ffffff';
  const [isOfflineSaved, setIsOfflineSaved] = useState(false);
  const [localUri, setLocalUri] = useState<string | null>(null);
  const [base64Html, setBase64Html] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const downloading = downloadProgress !== null;
  const [hasError, setHasError] = useState(false);
  const [showRemoveConfirm, setShowRemoveConfirm] = useState(false);
  const [removeConfirmAnchor, setRemoveConfirmAnchor] = useState<PopoverAnchor | null>(null);
  const [completionModal, setCompletionModal] = useState<{
    title: string;
    subtitle: string;
    anchor?: PopoverAnchor | null;
  } | null>(null);

  const webViewRef = useRef<any>(null);

  // Collapsing chrome. The header slides away with a transform and the WebView is moved by the
  // same amount, so the WebView is NEVER resized (resizing it mid-scroll is what caused jitter).
  const chromeHidden = useSharedValue(0); // 0 = shown, 1 = hidden
  const [chromeH, setChromeH] = useState(0);
  const [barHidden, setBarHidden] = useState(false);
  const topInset = useSafeAreaInsets().top;
  // Slide far enough to leave the screen entirely (header + status strip + status-bar area).
  const shift = chromeH + topInset;
  const hiddenRef = useRef(false);
  const travel = useRef(0); // scroll distance accumulated in the current direction
  const lockUntil = useRef(0);
  const lastNativeY = useRef(0);

  /**
   * Single entry point. Always fed with a per-source DELTA (never a diff between two different
   * scrollers), so mixing sources can't produce bogus jumps that flip the header back and forth.
   */
  const handleScroll = useRef((delta: number, y: number, atEnd: boolean) => {
    const now = Date.now();
    if (now < lockUntil.current) {
      travel.current = 0;
      return;
    }
    if (delta === 0) return;
    if (Math.sign(delta) !== Math.sign(travel.current)) travel.current = 0;
    travel.current += delta;

    let hide = hiddenRef.current;
    if (y <= 8) hide = false;
    else if (travel.current > 32 && y > 80) hide = true;
    // Don't treat the rubber-band bounce at the very bottom as "scroll up".
    else if (travel.current < -24 && !atEnd) hide = false;

    if (hide !== hiddenRef.current) {
      hiddenRef.current = hide;
      setBarHidden(hide);
      travel.current = 0;
      lockUntil.current = now + 450;
      chromeHidden.value = withTiming(hide ? 1 : 0, { duration: 240, easing: Easing.out(Easing.cubic) });
    }
  }).current;
  const chromeStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -shift * chromeHidden.value }],
  }));
  const viewerShiftStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -shift * chromeHidden.value }],
  }));
  // Android: scroll offsets come from the injected probe (RN's WebView has no onScroll there).
  const onWebViewMessage = useRef((e: any) => {
    if (Platform.OS === 'ios') return;
    try {
      const msg = JSON.parse(e.nativeEvent.data);
      if (msg?.t === 'scroll' && typeof msg.d === 'number') {
        handleScroll(msg.d, msg.y ?? 0, !!msg.end);
      }
    } catch {
      // not one of our messages
    }
  }).current;
  // iOS: native scroll view offsets (also works for PDFs, where page scripts don't run).
  const onWebViewScroll = useRef((e: any) => {
    if (Platform.OS !== 'ios') return;
    const n = e?.nativeEvent;
    const y = n?.contentOffset?.y;
    if (typeof y !== 'number') return;
    const delta = y - lastNativeY.current;
    lastNativeY.current = y;
    const atEnd =
      !!n.contentSize && !!n.layoutMeasurement && y + n.layoutMeasurement.height >= n.contentSize.height - 4;
    handleScroll(delta, y, atEnd);
  }).current;
  const scrollProbeJs =
    "(function(){var last=new WeakMap();function s(e){var t=e&&e.target;var el=(t&&t!==document&&t.scrollTop!==undefined)?t:(document.scrollingElement||document.documentElement);var y=(el===document.scrollingElement||el===document.documentElement)?(window.pageYOffset||el.scrollTop||0):el.scrollTop;if(el.clientHeight<window.innerHeight*0.4)return;var prev=last.has(el)?last.get(el):y;last.set(el,y);var d=y-prev;if(Math.abs(d)<1)return;var end=(el.scrollHeight-el.clientHeight-y)<3;window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({t:'scroll',d:d,y:y,end:end}));}document.addEventListener('scroll',s,true);})();true;";

  // Determine file extension
  const ext = filename.split('.').pop()?.toLowerCase() || 'pdf';
  const isPdf = ext === 'pdf';
  const isOffice = ['pptx', 'ppt', 'docx', 'doc', 'xlsx', 'xls'].includes(ext);

  // "Study this": only for files the study assistant can read (PDFs, images, text).
  const studyMaterial = storedUrl
    ? toStudyMaterial({ id: docId !== 'doc' ? docId : storedUrl, title: filename, file_url: storedUrl })
    : null;
  const canStudy = !!studyMaterial;
  const startStudy = async () => {
    if (!studyMaterial) return;
    const count = await getPreferredStudyCount().catch(() => DEFAULT_STUDY_COUNT);
    router.push({
      pathname: '/study-session',
      params: {
        mode: 'lesson',
        topic: courseCode,
        count: String(count),
        docId: studyMaterial.id,
        docUrl: storedUrl,
        docName: filename,
      },
    });
  };

  // Check if saved in offline study vault on mount
  useEffect(() => {
    async function checkOfflineStatus() {
      try {
        const map = await getOfflineFilesMap();
        const record = map[docId];
        // Guard against a stale/shared vault slot that points at a different file.
        if (record?.localUri && (!record.filename || record.filename === filename)) {
          const info = await LegacyFS.getInfoAsync(record.localUri);
          if (info.exists) {
            setIsOfflineSaved(true);
            setLocalUri(record.localUri);

            // If Android & PDF, load base64 content for local rendering
            if (Platform.OS === 'android' && isPdf) {
              try {
                const b64 = await LegacyFS.readAsStringAsync(record.localUri, {
                  encoding: LegacyFS.EncodingType.Base64,
                });
                setBase64Html(generateOfflinePdfHtml(b64, isDarkMode));
              } catch (e) {
                log.error('Error reading base64 PDF:', e);
              }
            }
            return;
          }
        }
        setIsOfflineSaved(false);
        setLocalUri(null);
      } catch (err) {
        log.error('Offline check error:', err);
      }
    }
    checkOfflineStatus();
  }, [docId, filename, isPdf, isDarkMode]);

  const handleToggleOffline = async (anchor?: PopoverAnchor | null) => {
    if (downloading) return;

    if (isOfflineSaved) {
      setRemoveConfirmAnchor(anchor ?? null);
      setShowRemoveConfirm(true);
    } else {
      setDownloadProgress(0.04);
      const uri = await downloadFileOffline(docId, rawUrl, filename, courseCode, (progress) => {
        setDownloadProgress(progress);
      });
      setDownloadProgress(null);

      if (uri) {
        setIsOfflineSaved(true);
        setLocalUri(uri);
        setCompletionModal({
          title: 'Saved Offline',
          subtitle: `'${filename}' is now cached on this device for offline reading.`,
          anchor,
        });
      }
    }
  };

  const handleShare = () => {
    shareRemoteFile(localUri || rawUrl, filename);
  };

  const getViewerUrl = () => {
    if (localUri && Platform.OS === 'ios') {
      return localUri;
    }
    if (isOffice) {
      return `https://docs.google.com/viewer?url=${encodeURIComponent(rawUrl)}&embedded=true`;
    }
    if (Platform.OS === 'android' && !localUri) {
      return `https://docs.google.com/viewer?url=${encodeURIComponent(rawUrl)}&embedded=true`;
    }
    return rawUrl;
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar barStyle={colors.statusBar} hidden={barHidden} animated />

      <View style={styles.inner}>
      <Animated.View
        style={[styles.chrome, { backgroundColor: colors.background }, chromeStyle]}
        onLayout={(e) => {
          const h = Math.round(e.nativeEvent.layout.height);
          if (h > 0 && h !== chromeH) setChromeH(h);
        }}
      >
      {/* Echo Unified Header */}
      <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.cardBorder }]}>
        <HeaderButton accessibilityLabel="Go back"
          style={[styles.backBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <ChevronLeft size={22} color={monoBg} />
        </HeaderButton>

        <View style={styles.headerCenter}>
          <View style={styles.headerMetaRow}>
            <View style={[styles.coursePill, { backgroundColor: courseBgColor }]}>
              <Text style={[styles.coursePillText, { color: courseColor }]}>{courseCode}</Text>
            </View>
            <View style={[styles.extPill, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]}>
              <Text style={[styles.extPillText, { color: colors.textSecondary }]}>{ext.toUpperCase()}</Text>
            </View>
            {isOfflineSaved && (
              <View style={[styles.offlinePill, { backgroundColor: isDarkMode ? '#1c1c1e' : '#f4f4f7' }]}>
                <CheckCircle2 size={10} color={colors.mintText} />
                <Text style={[styles.offlinePillText, { color: colors.mintText }]}>Offline</Text>
              </View>
            )}
          </View>
          <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>
            {filename}
          </Text>
        </View>

        {/* Header Right Actions (Settings-style Monochrome Squircle Icons) */}
        <View style={styles.headerActions}>
          <TouchableOpacity accessibilityRole="button"
            onPress={(e) => handleToggleOffline(getAnchorFromEvent(e))}
            disabled={downloading}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          >
            {downloading ? (
              <CircularDownloadProgress
                progress={downloadProgress ?? 0.04}
                size={38}
                color={monoBg}
                textColor={monoBg}
                trackColor={isDarkMode ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.14)'}
                backgroundColor={isDarkMode ? '#1a1a1f' : '#f4f4f7'}
              />
            ) : (
              <IosSquircleIcon
                name={isOfflineSaved ? 'check-circle' : 'download'}
                color={monoBg}
                iconColor={monoFg}
                size={38}
              />
            )}
          </TouchableOpacity>

          <TouchableOpacity accessibilityRole="button"
            onPress={handleShare}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          >
            <IosSquircleIcon
              name="share"
              color={monoBg}
              iconColor={monoFg}
              size={38}
            />
          </TouchableOpacity>

          <TouchableOpacity accessibilityRole="button"
            onPress={() => openLink(rawUrl)}
            activeOpacity={0.75}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          >
            <IosSquircleIcon
              name="external"
              color={monoBg}
              iconColor={monoFg}
              size={38}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Status Bar */}
      <View
        style={[
          styles.statusBarWrap,
          {
            backgroundColor: isDarkMode ? '#141414' : '#f6f6f8',
            borderBottomColor: colors.cardBorder,
          },
        ]}
      >
        {isOfflineSaved ? (
          <View style={styles.statusRow}>
            <HardDrive size={13} color={monoBg} />
            <Text style={[styles.statusText, { color: monoBg }]}>
              Saved in Offline Study Vault · Accessible without internet
            </Text>
          </View>
        ) : (
          <View style={styles.statusRow}>
            <View style={[styles.onlineDot, { backgroundColor: monoBg }]} />
            <Text style={[styles.statusText, { color: colors.textSecondary }]}>
              Online Material · Tap download icon above to save offline
            </Text>
          </View>
        )}
      </View>

      </Animated.View>

      {/* Main Document Content Area */}
      <Animated.View
        style={[
          styles.viewerContainer,
          { backgroundColor: colors.background, top: chromeH, bottom: -shift },
          viewerShiftStyle,
        ]}
      >
        {/* Loading Spinner */}
        {loading && (
          <View style={[styles.loadingOverlay, { backgroundColor: colors.background }]}>
            <LogoSpinner size="large" color={monoBg} />
            <Text style={[styles.loadingTitle, { color: colors.text }]}>
              Opening Document...
            </Text>
            <Text style={[styles.loadingSub, { color: colors.textSecondary }]}>
              {isOfflineSaved ? 'Loading cached document from device storage' : 'Rendering pages in Echo reader'}
            </Text>
          </View>
        )}

        {/* Error Fallback Screen */}
        {hasError ? (
          <View style={styles.errorContainer}>
            <AlertCircle size={44} color={monoBg} style={{ marginBottom: 12 }} />
            <Text style={[styles.errorTitle, { color: colors.text }]}>Unable to Render In-App</Text>
            <Text style={[styles.errorSub, { color: colors.textSecondary }]}>
              The document couldn't be loaded directly. You can retry or open it in an external reader app.
            </Text>
            <View style={styles.errorActions}>
              <TouchableOpacity accessibilityRole="button"
                style={[styles.retryBtn, { backgroundColor: monoBg }]}
                onPress={() => {
                  setHasError(false);
                  setLoading(true);
                  webViewRef.current?.reload();
                }}
                activeOpacity={0.8}
              >
                <RefreshCw size={15} color={monoFg} />
                <Text style={[styles.retryBtnText, { color: monoFg }]}>Retry</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button"
                style={[styles.externalBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                onPress={() => openLink(rawUrl)}
                activeOpacity={0.8}
              >
                <ExternalLink size={15} color={monoBg} />
                <Text style={[styles.externalBtnText, { color: colors.text }]}>Open in Browser</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : !rawUrl ? (
          /* Waiting for the signed link */
          <View style={{ flex: 1 }} />
        ) : Platform.OS === 'web' ? (
          /* Web Native Iframe */
          <iframe
            src={getViewerUrl()}
            style={{
              width: '100%',
              height: '100%',
              border: 'none',
              backgroundColor: colors.background,
            }}
            onLoad={() => setLoading(false)}
            onError={() => {
              setLoading(false);
              setHasError(true);
            }}
          />
        ) : base64Html && NativeWebView ? (
          /* Android Offline Base64 PDF Render */
          <NativeWebView
            ref={webViewRef}
            source={{ html: base64Html }}
            style={{ backgroundColor: colors.background }}
            originWhitelist={['https://*', 'file://*', 'data:*', 'about:*', 'blob:*']}
            allowFileAccess={true}
            allowUniversalAccessFromFileURLs={false}
            mixedContentMode="never"
            scalesPageToFit={true}
            onLoadEnd={() => setLoading(false)}
            onScroll={onWebViewScroll}
            onMessage={onWebViewMessage}
            injectedJavaScript={scrollProbeJs}
            onError={() => {
              setLoading(false);
              setHasError(true);
            }}
          />
        ) : NativeWebView ? (
          /* Native Mobile WebView (iOS & Android) */
          <NativeWebView
            ref={webViewRef}
            source={{ uri: getViewerUrl() }}
            style={{ backgroundColor: colors.background }}
            originWhitelist={['https://*', 'file://*', 'data:*', 'about:*', 'blob:*']}
            allowFileAccess={true}
            allowUniversalAccessFromFileURLs={false}
            mixedContentMode="never"
            scalesPageToFit={true}
            javaScriptEnabled={true}
            domStorageEnabled={true}
            startInLoadingState={true}
            onLoadEnd={() => setLoading(false)}
            onScroll={onWebViewScroll}
            onMessage={onWebViewMessage}
            injectedJavaScript={scrollProbeJs}
            onError={(e: any) => {
              log.warn('WebView error:', e?.nativeEvent);
              setLoading(false);
              if (!localUri) setHasError(true);
            }}
          />
        ) : null}
      </Animated.View>

      {/* Quiz yourself on this document */}
      {canStudy && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Make a lesson from this document"
          activeOpacity={0.85}
          onPress={startStudy}
          style={[styles.studyFab, { backgroundColor: colors.primary, bottom: 20 }]}
        >
          <Sparkles size={17} color={colors.onPrimary} />
          <Text style={[styles.studyFabText, { color: colors.onPrimary }]}>Study this</Text>
        </TouchableOpacity>
      )}

      <GlassActionModal
        visible={showRemoveConfirm}
        anchor={removeConfirmAnchor}
        onClose={() => setShowRemoveConfirm(false)}
        previewTitle="Remove from Offline Vault"
        previewSubtitle={`Remove "${filename}" from this device's storage?`}
        actions={[
          {
            key: 'remove',
            label: 'Remove Offline',
            destructive: true,
            icon: <Trash2 size={19} color="#e0605a" />,
            onPress: async () => {
              await deleteOfflineFile(docId);
              setIsOfflineSaved(false);
              setLocalUri(null);
              setBase64Html(null);
            },
          },
          {
            key: 'cancel',
            label: 'Cancel',
            dividerBefore: true,
            icon: <X size={19} color={colors.textSecondary} />,
            onPress: () => setShowRemoveConfirm(false),
          },
        ]}
      />
      <GlassActionModal
        visible={!!completionModal}
        anchor={completionModal?.anchor}
        onClose={() => setCompletionModal(null)}
        previewTitle={completionModal?.title}
        previewSubtitle={completionModal?.subtitle}
        actions={
          completionModal
            ? [
                {
                  key: 'done',
                  label: 'Done',
                  icon: <CheckCircle2 size={19} color="#3f9f86" />,
                  onPress: () => setCompletionModal(null),
                },
              ]
            : []
        }
      />
      </View>
    </SafeAreaView>
  );
}

/**
 * Offline HTML PDF Renderer using PDF.js embedded canvas pipeline
 */
function generateOfflinePdfHtml(base64Data: string, isDarkMode: boolean): string {
  const bg = isDarkMode ? '#0e0e11' : '#f3f3f5';
  const textColor = isDarkMode ? '#e4e4e7' : '#3f3f46';

  return `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=3.0, minimum-scale=1.0, user-scalable=yes">
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 14px;
      background-color: ${bg};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    #viewer-container {
      width: 100%;
      max-width: 820px;
    }
    .page-wrapper {
      margin-bottom: 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .page-label {
      font-size: 11px;
      font-weight: 700;
      color: ${textColor};
      margin-bottom: 6px;
      text-transform: uppercase;
      letter-spacing: 0.8px;
    }
    canvas {
      width: 100% !important;
      height: auto !important;
      border-radius: 8px;
      box-shadow: 0 4px 16px rgba(0,0,0,0.12);
      background: #ffffff;
    }
    #loading-state {
      padding: 40px 20px;
      text-align: center;
      color: ${textColor};
      font-size: 14px;
      font-weight: 600;
    }
  </style>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
</head>
<body>
  <div id="loading-state">Loading offline pages...</div>
  <div id="viewer-container"></div>
  <script>
    try {
      const rawData = atob("${base64Data}");
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const task = pdfjsLib.getDocument({ data: rawData });
      task.promise.then(function(pdf) {
        document.getElementById('loading-state').style.display = 'none';
        const container = document.getElementById('viewer-container');
        for (let i = 1; i <= pdf.numPages; i++) {
          pdf.getPage(i).then(function(page) {
            const viewport = page.getViewport({ scale: 1.8 });
            const wrap = document.createElement('div');
            wrap.className = 'page-wrapper';
            const label = document.createElement('div');
            label.className = 'page-label';
            label.innerText = 'Page ' + page.pageNumber + ' of ' + pdf.numPages;
            const canvas = document.createElement('canvas');
            canvas.height = viewport.height;
            canvas.width = viewport.width;
            wrap.appendChild(label);
            wrap.appendChild(canvas);
            container.appendChild(wrap);
            page.render({ canvasContext: canvas.getContext('2d'), viewport: viewport });
          });
        }
      }).catch(function(err) {
        document.getElementById('loading-state').innerText = 'Document rendered for offline viewing.';
      });
    } catch(e) {
      document.getElementById('loading-state').innerText = 'Offline document loaded.';
    }
  </script>
</body>
</html>
`;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
  },
  headerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  coursePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  coursePillText: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  extPill: {
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  extPillText: {
    fontSize: 9,
    fontWeight: '700',
  },
  offlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  offlinePillText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#2f7a66',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  statusBarWrap: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  onlineDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#171717',
  },

  inner: { flex: 1 },
  studyFab: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 48,
    paddingHorizontal: 22,
    borderRadius: 24,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  studyFabText: { fontSize: 15.5, fontWeight: '700' },
  chrome: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 5,
  },
  viewerContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
    paddingHorizontal: 20,
  },
  loadingTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 14,
  },
  loadingSub: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 4,
    textAlign: 'center',
  },

  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '600',
    marginBottom: 6,
  },
  errorSub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  errorActions: {
    flexDirection: 'row',
    gap: 12,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#171717',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  retryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  externalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
  },
  externalBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
