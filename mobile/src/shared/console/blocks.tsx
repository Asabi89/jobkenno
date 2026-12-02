/**
 * NativeWind reads leading-[1.15] as 1.15 rem: unitless line heights are written as numbers (font size × ratio).
 *
 * Console building blocks — prototype frontend/js/components/admin.js + console.js helpers: page head, KPI cards with
 * trend, tabs, cards, panel, status pills, skill tags, buttons, score ring, people (photo or initials), pager.
 */
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { asset } from '@/shared/assets';
import { colors } from '@/shared/theme/tokens';
import { Grid, Icon, Text, cn, type IconName } from '@/shared/ui';

export const NAVY = '#0F1B45';

/** Page title (console-h1, 30 px in Admin) + subtitle, actions on the right. */
export function Head({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  const { width } = useWindowDimensions();
  return (
    <View className="flex-row flex-wrap items-start justify-between gap-3">
      <View className="min-w-0 shrink">
        <Text
          accessibilityRole="header"
          className="font-display font-bold tracking-[-0.3px]"
          style={{ fontSize: width < 640 ? 24 : 30, lineHeight: (width < 640 ? 24 : 30) * 1.15, color: NAVY }}
        >
          {title}
        </Text>
        {sub ? <Text className="mt-1 text-[15px] text-muted">{sub}</Text> : null}
      </View>
      {actions ? <View className="flex-row flex-wrap gap-2">{actions}</View> : null}
    </View>
  );
}

export type Kpi = [
  icon: IconName,
  label: string,
  value: string,
  delta: string,
  up: boolean,
  good: boolean,
  color: string,
  tint: string,
];

/** KPI cards: 2 per row, 3 from 768 px, `xl` per row from 1280 px. `good` decides green / red. */
export function Kpis({ items, xl = 5 }: { items: Kpi[]; xl?: number }) {
  const { width } = useWindowDimensions();
  const cols = width >= 1280 ? xl : width >= 768 ? 3 : 2;
  return (
    <Grid
      className="mt-4"
      items={items}
      cols={cols}
      gap={12}
      render={([ic, label, value, delta, up, good, c, tint]) => (
        <View className="flex-1 flex-row items-center gap-3 rounded-[14px] border border-[#EEF0F3] bg-white p-3.5">
          <View className="h-12 w-12 items-center justify-center rounded-full" style={{ backgroundColor: tint }}>
            <Icon name={ic} size={24} strokeWidth={2} color={c} />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-[13px]">{label}</Text>
            <View className="flex-row flex-wrap items-baseline gap-x-2">
              <Text className="font-display text-[24px] font-bold" style={{ color: NAVY }}>
                {value}
              </Text>
              {delta ? (
                <Text
                  className={cn('text-[12.5px] font-semibold', good ? 'text-success' : 'text-danger')}
                >{`${up ? '↑' : '↓'} ${delta}`}</Text>
              ) : null}
            </View>
            {delta ? <Text className="text-[11.5px] text-muted">vs last month</Text> : null}
          </View>
        </View>
      )}
    />
  );
}

/** Underlined tabs (yellow bar under the active one). */
export function Tabs({
  items,
  active,
  onChange,
}: {
  items: [string, string][];
  active: string;
  onChange?: (k: string) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      className="mt-4 border-b border-[#EEF0F3]"
      contentContainerClassName="gap-7"
    >
      {items.map(([k, l]) => {
        const on = k === active;
        return (
          <Pressable
            key={k}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange?.(k)}
            className={cn('-mb-px border-b-[3px] pb-2.5', on ? 'border-brand' : 'border-transparent')}
          >
            <Text className={cn('text-[14.5px]', on ? 'font-semibold' : '')} style={{ color: on ? NAVY : '#3B414D' }}>
              {l}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Admin card: title (17 px navy), optional subtitle, extra on the right. */
export function Card({
  title,
  sub,
  extra,
  children,
  className = '',
}: {
  title: string;
  sub?: string;
  extra?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <View className={cn('min-w-0 rounded-[14px] border border-[#EEF0F3] bg-white px-[18px] pb-4 pt-[18px]', className)}>
      <View className="flex-row flex-wrap items-start justify-between gap-2">
        <View className="min-w-0 shrink">
          <Text
            accessibilityRole="header"
            className="font-display text-[17px] font-bold"
            style={{ color: NAVY, lineHeight: 17 * 1.25 }}
          >
            {title}
          </Text>
          {sub ? <Text className="text-[12.5px] text-muted">{sub}</Text> : null}
        </View>
        {extra}
      </View>
      {children}
    </View>
  );
}

/** Recruit panel: title (18.5 px), subtitle, « View all → » link; `lead`: an icon before the title. */
export function Panel({
  title,
  sub,
  link,
  onLink,
  lead,
  children,
}: {
  title: string;
  sub?: string;
  link?: string;
  onLink?: () => void;
  lead?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View className="min-w-0 rounded-[14px] border border-[#EEF0F3] bg-white px-[18px] pb-4 pt-[18px]">
      <View className="flex-row flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <View className="min-w-0 shrink flex-row items-start gap-2.5">
          {lead ? <View className="mt-0.5">{lead}</View> : null}
          <View className="min-w-0 shrink">
            <Text
              accessibilityRole="header"
              className="font-display text-[18.5px] font-bold"
              style={{ lineHeight: 18.5 * 1.25 }}
            >
              {title}
            </Text>
            {sub ? <Text className="mt-0.5 text-[13.5px] text-muted">{sub}</Text> : null}
          </View>
        </View>
        {link ? (
          <Pressable accessibilityRole="link" onPress={onLink} className="flex-row items-center gap-1.5">
            <Text className="text-[13px] font-medium text-[#2F6FE4]">{link}</Text>
            <Icon name="arrow-right" size={16} strokeWidth={2.2} color="#2F6FE4" />
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

const PILLS: Record<string, [string, string, IconName | '']> = {
  Verified: ['#16A34A', '#E4F7EA', 'circle-check'],
  Active: ['#16A34A', '#E4F7EA', 'circle-check'],
  Approved: ['#16A34A', '#E4F7EA', 'circle-check'],
  Operational: ['#16A34A', '#E4F7EA', 'circle-check'],
  Success: ['#16A34A', '#E4F7EA', 'circle-check'],
  Paid: ['#16A34A', '#E4F7EA', ''],
  Connected: ['#16A34A', '#E4F7EA', 'circle-check'],
  Pending: ['#B7791F', '#FFF4CC', 'circle-dot'],
  Trial: ['#B7791F', '#FFF4CC', 'circle-dot'],
  'Under review': ['#E5484D', '#FDECEC', 'circle-alert'],
  Running: ['#2F7BEA', '#E8F1FE', 'loader'],
  Suspended: ['#E5484D', '#FDECEC', 'circle-x'],
  Rejected: ['#E5484D', '#FDECEC', 'circle-x'],
  'Past due': ['#E5484D', '#FDECEC', 'circle-x'],
  Failed: ['#E5484D', '#FDECEC', 'circle-x'],
  Blocked: ['#E5484D', '#FDECEC', 'circle-x'],
  Cancelled: ['#5F6778', '#F2F3F4', 'circle-minus'],
  Expired: ['#5F6778', '#F2F3F4', 'clock-3'],
  Deleted: ['#5F6778', '#F2F3F4', 'trash-2'],
  High: ['#E5484D', '#FDECEC', ''],
  Medium: ['#B7791F', '#FFF4CC', ''],
  Low: ['#16A34A', '#E4F7EA', ''],
};

/** Admin status pill (icon or dot + label). */
export function Pill({ status }: { status: string }) {
  const [c, bg, ic] = PILLS[status] ?? ['#5F6778', '#F2F3F4', ''];
  return (
    <View className="h-6 flex-row items-center gap-1.5 self-start rounded-[7px] px-2" style={{ backgroundColor: bg }}>
      {ic ? (
        <Icon name={ic} size={14} strokeWidth={2.2} color={c} />
      ) : (
        <View className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: c }} />
      )}
      <Text className="text-[12px] font-medium" style={{ color: c }}>
        {status}
      </Text>
    </View>
  );
}

const STATUS: Record<string, [string, string]> = {
  Active: ['#16A34A', '#E4F7EA'],
  Paused: ['#B7791F', '#FFF4CC'],
  Closed: ['#5F6778', '#F2F3F4'],
  Draft: ['#5F6778', '#F2F3F4'],
};

/** Recruit job status pill (Active, Paused…). */
export function StatusPill({ status }: { status: string }) {
  const [c, bg] = STATUS[status] ?? STATUS.Draft;
  return (
    <View className="h-7 flex-row items-center gap-1.5 self-start rounded-[8px] px-2.5" style={{ backgroundColor: bg }}>
      <View className="h-2 w-2 rounded-full" style={{ backgroundColor: c }} />
      <Text className="text-[12.5px] font-medium" style={{ color: c }}>
        {status}
      </Text>
    </View>
  );
}

/** Small grey skill tags, « +N » after `max`. */
export function SkillTags({ skills, max = 3, small = false }: { skills: string[]; max?: number; small?: boolean }) {
  const box = small ? 'h-[22px] rounded-[6px] px-[7px]' : 'h-6 rounded-[7px] px-[9px]';
  const text = small ? 'text-[11px]' : 'text-[11.5px]';
  return (
    <>
      {skills.slice(0, max).map((s) => (
        <View key={s} className={cn('items-center justify-center bg-[#F4F5F7]', box)}>
          <Text className={cn(text, 'text-[#3B414D]')}>{s}</Text>
        </View>
      ))}
      {skills.length > max ? (
        <View className={cn('items-center justify-center rounded-full border border-[#E9EBEF] bg-white', box)}>
          <Text className={cn(text, 'text-[#3B414D]')}>+{skills.length - max}</Text>
        </View>
      ) : null}
    </>
  );
}

/** console-btn (white, 1 px border) · primary (yellow) · navy (Admin). */
export function ConsoleButton({
  label,
  icon,
  variant = 'default',
  onPress,
  className = '',
}: {
  label: string;
  icon?: IconName;
  variant?: 'default' | 'primary' | 'navy';
  onPress?: () => void;
  className?: string;
}) {
  const v = {
    default: ['#FFFFFF', '#E3E6EB', colors.ink, 'font-medium'],
    primary: ['#FECE1D', '#FECE1D', colors.ink, 'font-semibold'],
    navy: ['#13235B', '#13235B', '#FFFFFF', 'font-semibold'],
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className={cn('h-[38px] flex-row items-center justify-center gap-2 rounded-[9px] border px-[14px]', className)}
      style={{ backgroundColor: v[0], borderColor: v[1] }}
    >
      {icon ? <Icon name={icon} size={16} strokeWidth={variant === 'default' ? 2 : 2.2} color={v[2]} /> : null}
      <Text className={cn('text-[13px]', v[3])} style={{ color: v[2] }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Score ring (« 94% » in a coloured circle). */
export function ScoreRing({
  value,
  color,
  size = 46,
  stroke = 4.5,
}: {
  value: number;
  color: string;
  size?: number;
  stroke?: number;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <View
      accessibilityLabel={`${value} %`}
      className="shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#EEF0F3" strokeWidth={stroke} />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(c * value) / 100} ${c}`}
        />
      </Svg>
      <Text className="text-[12px] font-bold">{value}%</Text>
    </View>
  );
}

const TINTS = ['#2F6FE4', '#7C3AED', '#16A34A', '#E8A800', '#EC4899', '#0EA5E9', '#E5484D', '#5F6778'];
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** Photo (assets/people/<id>.jpg) or initials on a colour picked from the text. */
export function Person({ who, size = 36 }: { who: string; size?: number }) {
  if (who.length > 2) {
    return (
      <Image
        source={asset(`assets/people/${who}.jpg` as never)}
        contentFit="cover"
        className="shrink-0 rounded-full"
        style={{ width: size, height: size }}
      />
    );
  }
  const t = TINTS[[...who].reduce((n, ch) => n + ch.charCodeAt(0), 0) % TINTS.length];
  return (
    <View
      className="shrink-0 items-center justify-center rounded-full"
      style={{ width: size, height: size, backgroundColor: t }}
    >
      <Text className="font-semibold text-[#fff]" style={{ fontSize: size * 0.38 }}>
        {who}
      </Text>
    </View>
  );
}

/** « Showing 1 to N of M » + page buttons (demo data). */
export function Pager({
  shown,
  total,
  label,
  onPage,
}: {
  shown: number;
  total: number;
  label: string;
  onPage?: (p: string) => void;
}) {
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-2 border-t border-[#EEF0F3] px-4 py-3">
      <Text className="text-[13px] text-muted">
        Showing 1 to {shown} of {total} {label} <Text className="text-[13px] text-faint">(demo data)</Text>
      </Text>
      <View className="flex-row gap-1.5">
        {['‹', '1', '2', '3', '…', '›'].map((p) => (
          <Pressable
            key={p}
            accessibilityRole="button"
            accessibilityLabel={`Page ${p}`}
            onPress={() => onPage?.(p)}
            className={cn(
              'h-9 min-w-9 items-center justify-center rounded-[8px] border px-2',
              p === '1' ? 'border-[#13235B] bg-[#13235B]' : 'border-[#E3E6EB] bg-white',
            )}
          >
            <Text className={cn('text-[13px]', p === '1' ? 'text-[#fff]' : 'text-ink')}>{p}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
