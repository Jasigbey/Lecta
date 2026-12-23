import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

/** Shown instead of a white screen when the build has no Supabase configuration. */
export function ConfigErrorScreen() {
  return (
    <View style={styles.root}>
      <Text style={styles.title}>Echo isn't set up correctly</Text>
      <Text style={styles.body}>
        This build is missing its server configuration. Please update the app, or contact support if this
        keeps happening.
      </Text>
      {__DEV__ ? (
        <Text style={styles.dev}>
          Developer: set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY (.env locally, EAS
          environment variables for builds).
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: '#ffffff' },
  title: { fontSize: 20, fontWeight: '700', color: '#111114', textAlign: 'center' },
  body: { fontSize: 15, color: '#5f5f6b', textAlign: 'center', marginTop: 10, lineHeight: 22 },
  dev: { fontSize: 12, color: '#9a3412', textAlign: 'center', marginTop: 18, lineHeight: 18 },
});
