import { LogBox } from 'react-native';

/**
 * Known-harmless warnings from third-party packages.
 *
 * - ImageBackground: NativeWind (react-native-css-interop) registers styling for every
 *   React Native component at startup, which touches the deprecated ImageBackground.
 *   Nothing in this app uses it. Remove this entry once NativeWind stops doing that.
 */
const IGNORED_WARNINGS = ['ImageBackground is deprecated'];

LogBox.ignoreLogs(IGNORED_WARNINGS);

const originalWarn = console.warn;
console.warn = (...args: unknown[]) => {
  const first = args[0];
  if (typeof first === 'string' && IGNORED_WARNINGS.some((text) => first.includes(text))) {
    return;
  }
  originalWarn(...args);
};
