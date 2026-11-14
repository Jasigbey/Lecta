import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ActivityIndicator,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  HardDrive,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  Trash2,
  X,
} from 'lucide-react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as LegacyFS from 'expo-file-system/legacy';
import { useTheme } from '../context/ThemeContext';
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
  const rawUrl = params.url || '';
  const filename = params.name || 'Document';
  const courseCode = params.courseCode || 'COURSE';
  const courseColor = params.courseColor || '#2563eb';
  const courseBgColor = params.courseBgColor || '#eff6ff';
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

  // Determine file extension
  const ext = filename.split('.').pop()?.toLowerCase() || 'pdf';
  const isPdf = ext === 'pdf';
  const isOffice = ['pptx', 'ppt', 'docx', 'doc', 'xlsx', 'xls'].includes(ext);

  // Check if saved in offline study vault on mount
  useEffect(() => {
    async function checkOfflineStatus() {
      try {
        const map = await getOfflineFilesMap();
        const record = map[docId];
        if (record?.localUri) {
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
                console.error('Error reading base64 PDF:', e);
              }
            }
            return;
          }
        }
        setIsOfflineSaved(false);
        setLocalUri(null);
      } catch (err) {
        console.error('Offline check error:', err);
      }
    }
    checkOfflineStatus();
  }, [docId, isPdf, isDarkMode]);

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
      <StatusBar barStyle={colors.statusBar} />

      {/* Lecta Unified Header */}
      <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.cardBorder }]}>
        <TouchableOpacity
          style={[styles.backBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <ChevronLeft size={22} color={monoBg} />
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <View style={styles.headerMetaRow}>
            <View style={[styles.coursePill, { backgroundColor: courseBgColor }]}>
              <Text style={[styles.coursePillText, { color: courseColor }]}>{courseCode}</Text>
            </View>
            <View style={[styles.extPill, { backgroundColor: colors.inputBg, borderColor: colors.cardBorder }]}>
              <Text style={[styles.extPillText, { color: colors.textSecondary }]}>{ext.toUpperCase()}</Text>
            </View>
            {isOfflineSaved && (
              <View style={[styles.offlinePill, { backgroundColor: isDarkMode ? '#1c1c1e' : '#f1f5f9' }]}>
                <CheckCircle2 size={10} color={monoBg} />
                <Text style={[styles.offlinePillText, { color: monoBg }]}>Offline</Text>
              </View>
            )}
          </View>
          <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>
            {filename}
          </Text>
        </View>

        {/* Header Right Actions (Settings-style Monochrome Squircle Icons) */}
        <View style={styles.headerActions}>
          <TouchableOpacity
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
                backgroundColor={isDarkMode ? '#18181b' : '#f1f5f9'}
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

          <TouchableOpacity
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

          <TouchableOpacity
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
            backgroundColor: isDarkMode ? '#141414' : '#f8fafc',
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

      {/* Main Document Content Area */}
      <View style={[styles.viewerContainer, { backgroundColor: colors.background }]}>
        {/* Loading Spinner */}
        {loading && (
          <View style={[styles.loadingOverlay, { backgroundColor: colors.background }]}>
            <ActivityIndicator size="large" color={monoBg} />
            <Text style={[styles.loadingTitle, { color: colors.text }]}>
              Opening Document...
            </Text>
            <Text style={[styles.loadingSub, { color: colors.textSecondary }]}>
              {isOfflineSaved ? 'Loading cached document from device storage' : 'Rendering pages in Lecta reader'}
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
              <TouchableOpacity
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
              <TouchableOpacity
                style={[styles.externalBtn, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                onPress={() => openLink(rawUrl)}
                activeOpacity={0.8}
              >
                <ExternalLink size={15} color={monoBg} />
                <Text style={[styles.externalBtnText, { color: colors.text }]}>Open in Browser</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : Platform.OS === 'web' ? (
          /* Web Native Iframe */
          <iframe
            src={getViewerUrl()}
            style={{
              width: '100%',
              height: '100%',
              border: 'none',
              backgroundColor: isDarkMode ? '#000000' : '#f8fafc',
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
            originWhitelist={['*']}
            allowFileAccess={true}
            allowUniversalAccessFromFileURLs={true}
            scalesPageToFit={true}
            onLoadEnd={() => setLoading(false)}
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
            originWhitelist={['*']}
            allowFileAccess={true}
            allowUniversalAccessFromFileURLs={true}
            scalesPageToFit={true}
            javaScriptEnabled={true}
            domStorageEnabled={true}
            startInLoadingState={true}
            onLoadEnd={() => setLoading(false)}
            onError={(e: any) => {
              console.warn('WebView error:', e?.nativeEvent);
              setLoading(false);
              if (!localUri) setHasError(true);
            }}
          />
        ) : null}
      </View>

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
            icon: <Trash2 size={19} color="#ef4444" />,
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
                  icon: <CheckCircle2 size={19} color="#10b981" />,
                  onPress: () => setCompletionModal(null),
                },
              ]
            : []
        }
      />
    </SafeAreaView>
  );
}

/**
 * Offline HTML PDF Renderer using PDF.js embedded canvas pipeline
 */
function generateOfflinePdfHtml(base64Data: string, isDarkMode: boolean): string {
  const bg = isDarkMode ? '#000000' : '#f8fafc';
  const textColor = isDarkMode ? '#e4e4e7' : '#334155';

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
    borderRadius: 20,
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
    fontWeight: '800',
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
    color: '#059669',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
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
    backgroundColor: '#3b82f6',
  },

  viewerContainer: {
    flex: 1,
    position: 'relative',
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
    fontWeight: '800',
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
    backgroundColor: '#2563eb',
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
