import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { router } from 'expo-router';

function goBack() {
  if (router.canGoBack()) router.back();
}

/**
 * Android has no native-stack swipe-back, so this adds a left-edge swipe that goes back.
 * iOS already provides it natively (see fullScreenGestureEnabled in the root Stack).
 */
export function EdgeSwipeBack() {
  if (Platform.OS !== 'android') return null;

  const gesture = Gesture.Pan()
    .activeOffsetX([-9999, 12])
    .failOffsetY([-24, 24])
    .onEnd((e) => {
      if (e.translationX > 70 || e.velocityX > 700) scheduleOnRN(goBack);
    });

  return (
    <GestureDetector gesture={gesture}>
      <View style={styles.edge} />
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  edge: {
    position: 'absolute',
    left: 0,
    top: 80,
    bottom: 80,
    width: 22,
    zIndex: 50,
  },
});
