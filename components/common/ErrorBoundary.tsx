import React, { Component, ErrorInfo, ReactNode } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Platform,
} from 'react-native';
import { AlertTriangle, RefreshCw, Home, ChevronDown, ChevronUp } from 'lucide-react-native';
import { router } from 'expo-router';
import { useTheme } from '../../context/ThemeContext';
import { log } from '../../lib/logger';

interface ErrorFallbackProps {
  error: Error | null;
  errorInfo: ErrorInfo | null;
  onReset: () => void;
  title?: string;
  subtitle?: string;
}

function ErrorFallbackView({
  error,
  errorInfo,
  onReset,
  title = 'Something Went Wrong',
  subtitle = "Echo encountered an unexpected issue while rendering this screen. Your data is safe.",
}: ErrorFallbackProps) {
  const { colors, isDarkMode } = useTheme();
  const [showDetails, setShowDetails] = React.useState(false);

  const handleGoHome = () => {
    onReset();
    router.replace('/(tabs)/dashboard');
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={colors.statusBar} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Warning Icon Badge */}
        <View
          style={[
            styles.iconWrapper,
            {
              backgroundColor: isDarkMode ? '#271212' : '#fef2f2',
              borderColor: isDarkMode ? '#451a1a' : '#fecaca',
            },
          ]}
        >
          <View
            style={[
              styles.iconInner,
              {
                backgroundColor: isDarkMode ? '#450a0a' : '#fee2e2',
              },
            ]}
          >
            <AlertTriangle size={36} color={colors.danger} strokeWidth={2.2} />
          </View>
        </View>

        {/* Headings */}
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {subtitle}
        </Text>

        {/* Action Buttons */}
        <View style={styles.actionGroup}>
          <TouchableOpacity accessibilityRole="button"
            style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
            onPress={onReset}
            activeOpacity={0.85}
          >
            <RefreshCw size={17} color={colors.onPrimary} />
            <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>Try Again</Text>
          </TouchableOpacity>

          <TouchableOpacity accessibilityRole="button"
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: colors.card,
                borderColor: colors.cardBorder,
              },
            ]}
            onPress={handleGoHome}
            activeOpacity={0.8}
          >
            <Home size={17} color={colors.text} />
            <Text style={[styles.secondaryBtnText, { color: colors.text }]}>
              Return to Home
            </Text>
          </TouchableOpacity>
        </View>

        {/* Technical Error Details Accordion */}
        {error && (
          <View style={styles.detailsContainer}>
            <TouchableOpacity accessibilityRole="button"
              style={[
                styles.detailsHeader,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.cardBorder,
                },
              ]}
              onPress={() => setShowDetails((prev) => !prev)}
              activeOpacity={0.7}
            >
              <Text style={[styles.detailsHeaderText, { color: colors.textSecondary }]}>
                {showDetails ? 'Hide Technical Details' : 'Show Technical Details'}
              </Text>
              {showDetails ? (
                <ChevronUp size={16} color={colors.textSecondary} />
              ) : (
                <ChevronDown size={16} color={colors.textSecondary} />
              )}
            </TouchableOpacity>

            {showDetails && (
              <View
                style={[
                  styles.detailsBox,
                  {
                    backgroundColor: isDarkMode ? '#0a0a0a' : '#f6f6f8',
                    borderColor: colors.cardBorder,
                  },
                ]}
              >
                <Text style={[styles.errorName, { color: colors.danger }]}>
                  {error.name}: {error.message}
                </Text>
                {error.stack && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                    <Text
                      style={[
                        styles.stackText,
                        { color: isDarkMode ? '#a3a3a3' : '#5f5f6b' },
                      ]}
                    >
                      {error.stack}
                    </Text>
                  </ScrollView>
                )}
                {errorInfo?.componentStack && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                    <Text
                      style={[
                        styles.stackText,
                        { color: isDarkMode ? '#737373' : '#a1a1aa' },
                      ]}
                    >
                      {errorInfo.componentStack}
                    </Text>
                  </ScrollView>
                )}
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: (props: { error: Error | null; resetError: () => void }) => ReactNode;
  title?: string;
  subtitle?: string;
  onCatch?: (error: Error, errorInfo: ErrorInfo) => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    log.error('Unhandled render error', error);
    this.setState({ errorInfo });
    if (this.props.onCatch) {
      this.props.onCatch(error, errorInfo);
    }
    log.error('Echo [ErrorBoundary] caught error:', error, errorInfo);
  }

  resetError = () => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
    });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback({
          error: this.state.error,
          resetError: this.resetError,
        });
      }

      return (
        <ErrorFallbackView
          error={this.state.error}
          errorInfo={this.state.errorInfo}
          onReset={this.resetError}
          title={this.props.title}
          subtitle={this.props.subtitle}
        />
      );
    }

    return this.props.children;
  }
}

/**
 * Higher-Order Component (HOC) to wrap any screen with an ErrorBoundary
 */
export function withErrorBoundary<P extends object>(
  ComponentToWrap: React.ComponentType<P>,
  title?: string,
  subtitle?: string
) {
  return function WrappedWithErrorBoundary(props: P) {
    return (
      <ErrorBoundary title={title} subtitle={subtitle}>
        <ComponentToWrap {...props} />
      </ErrorBoundary>
    );
  };
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 40,
  },
  iconWrapper: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  iconInner: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 340,
    marginBottom: 28,
  },
  actionGroup: {
    width: '100%',
    maxWidth: 320,
    gap: 12,
    marginBottom: 24,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 999,
    shadowColor: '#171717',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 999,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  detailsContainer: {
    width: '100%',
    maxWidth: 360,
    marginTop: 8,
  },
  detailsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  detailsHeaderText: {
    fontSize: 12,
    fontWeight: '700',
  },
  detailsBox: {
    marginTop: 8,
    padding: 12,
    borderRadius: 24,
    borderWidth: 1,
  },
  errorName: {
    fontSize: 12,
    fontWeight: '600',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  stackText: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    lineHeight: 16,
  },
});
