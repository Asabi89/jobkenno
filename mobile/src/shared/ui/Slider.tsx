/**
 * <input type="range" class="h-1.5 accent-[#FECE1D]"> as Chrome draws it: 4 px rounded track, the part before the
 * thumb in the accent colour, the rest dark grey (Chrome's contrast colour for a light accent), 16 px accent thumb. Drag or tap anywhere on it; the value snaps
 * to `step`. Responder events work the same on web, iOS and Android.
 */
import { createElement, useState } from 'react';
import { Platform, View, type GestureResponderEvent } from 'react-native';

import { colors } from '@/shared/theme/tokens';

type Props = {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  accessibilityLabel?: string;
};

const THUMB = 16;

export function Slider({ value, min, max, step = 1, onChange, accessibilityLabel }: Props) {
  const [width, setWidth] = useState(0);
  const clamped = Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
  const ratio = max > min ? (clamped - min) / (max - min) : 0;

  const pick = (e: GestureResponderEvent) => {
    if (!width) return;
    const ne = e.nativeEvent as any;
    const rawX = typeof ne.locationX === 'number' && Number.isFinite(ne.locationX)
      ? ne.locationX
      : typeof ne.offsetX === 'number' && Number.isFinite(ne.offsetX)
        ? ne.offsetX
        : 0;
    const span = Math.max(1, width - THUMB);
    const x = Math.min(Math.max(rawX - THUMB / 2, 0), span);
    const v = Math.min(max, Math.max(min, min + Math.round(((x / span) * (max - min)) / step) * step));
    if (Number.isFinite(v) && v !== value) onChange(v);
  };

  const left = ratio * Math.max(0, width - THUMB);
  const pct = `${Math.round(ratio * 100)}%`;

  if (Platform.OS === 'web') {
    return (
      <View
        className="relative h-6 min-w-0 flex-1 justify-center"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      >
        <View pointerEvents="none" className="h-1.5 overflow-hidden rounded-full bg-[#3B3B3B]">
          <View className="h-full" style={{ width: width ? left + THUMB / 2 : pct, backgroundColor: colors.brand.DEFAULT }} />
        </View>
        <View
          pointerEvents="none"
          className="absolute rounded-full border-2 border-white"
          style={{
            left: width ? left : `calc(${pct} - ${THUMB / 2}px)` as any,
            width: THUMB + 2,
            height: THUMB + 2,
            backgroundColor: colors.brand.DEFAULT,
            boxShadow: '0 1px 4px rgba(0,0,0,0.22)',
          }}
        />
        {createElement('input', {
          type: 'range',
          min,
          max,
          step,
          value: clamped,
          'aria-label': accessibilityLabel,
          onChange: (ev: any) => {
            const next = Number(ev?.target?.value);
            if (Number.isFinite(next) && next !== value) onChange(next);
          },
          onInput: (ev: any) => {
            const next = Number(ev?.target?.value);
            if (Number.isFinite(next) && next !== value) onChange(next);
          },
          style: {
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            opacity: 0,
            cursor: 'pointer',
            margin: 0,
            zIndex: 10,
          },
        })}
      </View>
    );
  }

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min, max, now: clamped }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) =>
        onChange(Math.min(max, Math.max(min, clamped + (e.nativeEvent.actionName === 'increment' ? step : -step))))
      }
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={pick}
      onResponderMove={pick}
      className="h-6 min-w-0 flex-1 justify-center"
    >
      <View pointerEvents="none" className="h-1.5 overflow-hidden rounded-full bg-[#3B3B3B]">
        <View className="h-full" style={{ width: left + THUMB / 2, backgroundColor: colors.brand.DEFAULT }} />
      </View>
      <View
        pointerEvents="none"
        className="absolute rounded-full"
        style={{ left, width: THUMB, height: THUMB, backgroundColor: colors.brand.DEFAULT }}
      />
    </View>
  );
}
