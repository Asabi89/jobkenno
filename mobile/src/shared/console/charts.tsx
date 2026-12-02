/**
 * Console charts (prototype admin.js): line / area chart, donut + legend, horizontal bars, and the deterministic
 * `wave` series of the demo. Drawn with react-native-svg; the line chart keeps the prototype's 560-unit view box and
 * scales to the card's width.
 */
import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';

import { Text } from '@/shared/ui';

import { NAVY } from './blocks';

/** Deterministic wavy series (no randomness: same chart on every load). */
export const wave = (n: number, base: number, amp: number, trend = 0, f = 2.3, ph = 0) =>
  Array.from({ length: n }, (_, i) => Math.max(0, Math.round(base + amp * Math.sin(i / f + ph) + amp * 0.4 * Math.sin(i / 0.9 + ph * 2) + trend * i)));

export type Series = [label: string, color: string, values: number[]];

export function LineChart({ series, xLabels, yMax, h = 170, area = true, unit = '', ticks = 4 }: { series: Series[]; xLabels: string[]; yMax: number; h?: number; area?: boolean; unit?: string; ticks?: number }) {
  const W = 560;
  const n = series[0][2].length;
  const x = (i: number) => 38 + (i * (W - 48)) / (n - 1);
  const y = (v: number) => h - (v * (h - 12)) / yMax;
  const path = (vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const fmt = (v: number) => `${v >= 1000 ? `${v / 1000}K` : v}${unit}`;
  return (
    <View>
      <View className="mt-2 flex-row flex-wrap gap-x-4 gap-y-1">
        {series.map(([l, c]) => (
          <View key={l} className="flex-row items-center gap-1.5">
            <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c }} />
            <Text className="text-[12px]">{l}</Text>
          </View>
        ))}
      </View>
      {/* Full width, height from the view box ratio (no layout measurement needed). */}
      <View className="mt-1 w-full" style={{ aspectRatio: W / (h + 22) }} accessibilityLabel={series.map((s) => s[0]).join(', ')}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${h + 22}`}>
            {Array.from({ length: ticks + 1 }, (_, i) => (yMax * i) / ticks).map((v) => (
              <G key={v}>
                <Line x1={38} x2={W - 10} y1={y(v)} y2={y(v)} stroke="#EEF0F3" />
                <SvgText x={0} y={y(v) + 4} fontSize={10} fill="#8A91A0">
                  {fmt(v)}
                </SvgText>
              </G>
            ))}
            {xLabels.map((l, i) => (
              <SvgText key={l} x={x(Math.round((i * (n - 1)) / (xLabels.length - 1))) - 12} y={h + 16} fontSize={10} fill="#8A91A0">
                {l}
              </SvgText>
            ))}
            {series.map(([l, c, vals]) => (
              <G key={l}>
                {area && <Path d={`${path(vals)} L${x(n - 1)} ${h} L${x(0)} ${h} Z`} fill={c} opacity={0.12} />}
                <Path d={path(vals)} fill="none" stroke={c} strokeWidth={2} />
              </G>
            ))}
        </Svg>
      </View>
    </View>
  );
}

export type Slice = [label: string, value: number, color: string, extra?: string];

/** Donut with the total in the middle. */
export function Donut({ items, total, caption, size = 150 }: { items: Slice[]; total: string; caption: string; size?: number }) {
  const sum = items.reduce((t, i) => t + i[1], 0);
  const r = 60;
  const c = 2 * Math.PI * r;
  // Each arc starts where the previous ones end.
  const arcs = items.map(([l, v, col], i) => ({ l, col, len: (c * v) / sum, off: items.slice(0, i).reduce((t, it) => t + (c * it[1]) / sum, 0) }));
  return (
    <View className="shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 160 160" style={{ position: 'absolute' }}>
        <G rotation={-90} origin="80, 80">
          {arcs.map(({ l, col, len, off }) => (
            <Circle key={l} cx={80} cy={80} r={r} fill="none" stroke={col} strokeWidth={20} strokeDasharray={`${Math.max(0, len - 2)} ${c}`} strokeDashoffset={-off} />
          ))}
        </G>
      </Svg>
      <Text className="font-display text-[22px] font-bold" style={{ color: NAVY }}>
        {total}
      </Text>
      <Text className="text-[11.5px] text-muted">{caption}</Text>
    </View>
  );
}

export function Legend({ items, unit = '%' }: { items: Slice[]; unit?: string }) {
  return (
    <View className="min-w-0 flex-1 gap-2">
      {items.map(([l, v, c, extra]) => (
        <View key={l} className="flex-row items-center gap-2">
          <View className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: c }} />
          <Text numberOfLines={1} className="min-w-0 flex-1 text-[12.5px]">
            {l}
          </Text>
          {extra ? <Text className="text-[12.5px] text-muted">{extra}</Text> : null}
          <Text className="w-10 text-right text-[12.5px]">
            {v}
            {unit}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Horizontal bars: label · bar · value · extra. */
export function HBars({ items, max, unit = '' }: { items: Slice[]; max: number; unit?: string }) {
  return (
    <View className="mt-3 gap-2.5">
      {items.map(([l, v, c, extra]) => (
        <View key={l} className="flex-row items-center gap-2">
          <Text numberOfLines={1} className="min-w-0 flex-1 text-[12.5px]">
            {l}
          </Text>
          <View className="h-2.5 overflow-hidden rounded-full bg-[#EEF0F3]" style={{ flex: 1.3, minWidth: 70 }}>
            <View className="h-full rounded-full" style={{ width: `${(v * 100) / max}%`, backgroundColor: c }} />
          </View>
          <Text className="w-11 text-right text-[12.5px]">
            {v.toLocaleString('en')}
            {unit}
          </Text>
          {extra !== undefined ? <Text className="w-10 text-right text-[12.5px] text-muted">{extra}</Text> : null}
        </View>
      ))}
    </View>
  );
}
