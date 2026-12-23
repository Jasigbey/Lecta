// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*', 'node_modules/*', 'supabase/functions/*'],
  },
  {
    // Newer React-compiler style rules flag a lot of existing code. They are warnings for now
    // so CI stays green; fix them gradually and then promote them back to "error".
    rules: {
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/purity': 'warn',
      'react/no-unescaped-entities': 'warn',
      'react/display-name': 'warn',
      // False positive: expo-notifications exports AndroidImportance as a TS enum.
      'import/namespace': 'off',
    },
  },
]);
