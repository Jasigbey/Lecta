import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';

const ITEM_H = 34;
const VISIBLE = 5;
const PAD = ((VISIBLE - 1) / 2) * ITEM_H;

interface ColumnProps {
  items: string[];
  index: number;
  onChange: (index: number) => void;
  width: number;
  color: string;
  label: string;
}

/** One scrolling column of an iOS-style wheel. Ticks a light haptic per row. */
function WheelColumn({ items, index, onChange, width, color, label }: ColumnProps) {
  const [scrollY] = useState(() => new Animated.Value(index * ITEM_H));
  const ref = useRef<React.ComponentRef<typeof Animated.ScrollView>>(null);
  const lastTick = useRef(index);

  // Follow outside changes (e.g. All-day switching the time).
  useEffect(() => {
    ref.current?.scrollTo({ y: index * ITEM_H, animated: false });
    lastTick.current = index;
  }, [index]);

  const settle = (y: number) => {
    const i = Math.max(0, Math.min(items.length - 1, Math.round(y / ITEM_H)));
    if (i !== index) onChange(i);
  };

  return (
    <Animated.ScrollView
      ref={ref}
      accessibilityLabel={label}
      accessibilityValue={{ text: items[index] }}
      style={{ width, height: ITEM_H * VISIBLE }}
      contentContainerStyle={{ paddingVertical: PAD }}
      contentOffset={{ x: 0, y: index * ITEM_H }}
      showsVerticalScrollIndicator={false}
      snapToInterval={ITEM_H}
      decelerationRate="fast"
      nestedScrollEnabled
      scrollEventThrottle={16}
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: true,
        listener: (e: any) => {
          const i = Math.round(e.nativeEvent.contentOffset.y / ITEM_H);
          if (i !== lastTick.current && i >= 0 && i < items.length) {
            lastTick.current = i;
            Haptics.selectionAsync().catch(() => {});
          }
        },
      })}
      onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.y)}
      onScrollEndDrag={(e) => {
        // No momentum (slow drag): settle right away.
        if (!e.nativeEvent.velocity || Math.abs(e.nativeEvent.velocity.y) < 0.05) settle(e.nativeEvent.contentOffset.y);
      }}
    >
      {items.map((it, i) => {
        const range = [(i - 2) * ITEM_H, (i - 1) * ITEM_H, i * ITEM_H, (i + 1) * ITEM_H, (i + 2) * ITEM_H];
        const opacity = scrollY.interpolate({ inputRange: range, outputRange: [0.25, 0.5, 1, 0.5, 0.25], extrapolate: 'clamp' });
        const scale = scrollY.interpolate({ inputRange: range, outputRange: [0.86, 0.94, 1, 0.94, 0.86], extrapolate: 'clamp' });
        return (
          <Animated.View key={it + i} style={[styles.item, { opacity, transform: [{ scale }] }]}>
            <Text style={[styles.itemText, { color }]}>{it}</Text>
          </Animated.View>
        );
      })}
    </Animated.ScrollView>
  );
}

const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
const PERIODS = ['AM', 'PM'];

interface Props {
  /** Minutes since midnight. */
  value: number;
  onChange: (minutes: number) => void;
  textColor: string;
  bandColor: string;
}

/** Hour / minute / AM-PM wheel, like the iOS inline time picker. */
export function TimeWheel({ value, onChange, textColor, bandColor }: Props) {
  const h24 = Math.floor(value / 60);
  const m = value % 60;
  const pm = h24 >= 12;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;

  const set = (hour12: number, minute: number, isPm: boolean) => {
    const h = (hour12 % 12) + (isPm ? 12 : 0);
    onChange(h * 60 + minute);
  };

  return (
    <View style={styles.wrap}>
      <View pointerEvents="none" style={[styles.band, { backgroundColor: bandColor }]} />
      <WheelColumn label="Hour" items={HOURS} index={h12 - 1} width={56} color={textColor} onChange={(i) => set(i + 1, m, pm)} />
      <WheelColumn label="Minute" items={MINUTES} index={m} width={56} color={textColor} onChange={(i) => set(h12, i, pm)} />
      <WheelColumn label="AM or PM" items={PERIODS} index={pm ? 1 : 0} width={56} color={textColor} onChange={(i) => set(h12, m, i === 1)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingVertical: 6 },
  band: { position: 'absolute', left: 8, right: 8, top: 6 + PAD, height: ITEM_H, borderRadius: 9 },
  item: { height: ITEM_H, alignItems: 'center', justifyContent: 'center' },
  itemText: { fontSize: 20, fontVariant: ['tabular-nums'] },
});
