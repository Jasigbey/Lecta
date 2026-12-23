import React, { createContext, useContext } from 'react';
import { Modal, ModalProps, StyleSheet, View, ViewProps } from 'react-native';
import Animated from 'react-native-reanimated';
import { usePopFromOrigin } from '../../hooks/usePopFromOrigin';
import { recordTouch, TouchPoint } from '../../lib/touch-origin';

type PopCtx = ReturnType<typeof usePopFromOrigin> | null;
const PopContext = createContext<PopCtx>(null);

interface PopModalProps extends Omit<ModalProps, 'animationType' | 'visible'> {
  visible: boolean;
  /** Where to grow from. Defaults to the last place the user tapped. */
  anchor?: TouchPoint | null;
  children: React.ReactNode;
}

/**
 * Drop-in replacement for a transparent <Modal>: the overlay fades in and the
 * <PopCard> inside expands out of the control that opened it, then collapses
 * back into it when `visible` turns false.
 */
export function PopModal({ visible, anchor, children, ...rest }: PopModalProps) {
  const pop = usePopFromOrigin(visible, anchor);
  return (
    <Modal {...rest} visible={pop.mounted} transparent animationType="none">
      <PopContext.Provider value={pop}>
        <Animated.View
          style={[StyleSheet.absoluteFill, pop.backdropStyle]}
          // Track taps inside the popup too, so nested popups also grow from their button.
          onStartShouldSetResponderCapture={(e) => {
            recordTouch(e.nativeEvent.pageX, e.nativeEvent.pageY);
            return false;
          }}
        >
          {children}
        </Animated.View>
      </PopContext.Provider>
    </Modal>
  );
}

/** The popup's card. Must be rendered inside a <PopModal>. */
export function PopCard({ style, onLayout, children, ...rest }: ViewProps & { children?: React.ReactNode }) {
  const pop = useContext(PopContext);
  if (!pop) return <View style={style} onLayout={onLayout} {...rest}>{children}</View>;
  return (
    <Animated.View
      ref={pop.ref}
      {...rest}
      style={[style, pop.cardStyle]}
      onLayout={(e) => {
        onLayout?.(e);
        pop.onLayout();
      }}
    >
      {children}
    </Animated.View>
  );
}
