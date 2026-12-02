/**
 * Data table of the console (prototype admin.js dataTable): a table from 1024 px, cards below (2 per row from
 * 768 px). The first column is the card title, the last one its top-right corner, the others a 2-column list.
 * React Native has no automatic table layout: each column takes a `flex` share (default 1) of the row.
 */
import type { ReactNode } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';

import { Grid, Text, cn } from '@/shared/ui';

export type Column<T> = { title: string; cell: (row: T) => ReactNode; flex?: number; card?: boolean };

const cellNode = (v: ReactNode, className = 'text-[12.5px]') => (typeof v === 'string' || typeof v === 'number' ? <Text numberOfLines={1} className={className}>{v}</Text> : v);

export function DataTable<T>({ columns, rows, onRow, empty = 'Nothing here.', minWidth = 760, rowKey }: { columns: Column<T>[]; rows: T[]; onRow?: (row: T) => void; empty?: string; minWidth?: number; rowKey: (row: T) => string }) {
  const { width } = useWindowDimensions();
  if (!rows.length) return <Text className="py-10 text-center text-[13.5px] text-muted">{empty}</Text>;
  const last = columns.length - 1;

  if (width >= 1024) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ minWidth, flex: 1 }}>
          <View className="flex-row bg-[#F8F9FB] py-2.5">
            {columns.map((c, i) => (
              <View key={c.title || i} className={cn(i === 0 && 'pl-3', i === last && 'items-end pr-3')} style={{ flex: c.flex ?? 1 }}>
                <Text className="text-[12.5px] font-medium text-[#3B414D]">{c.title}</Text>
              </View>
            ))}
          </View>
          {rows.map((r, k) => (
            <Pressable key={rowKey(r)} accessibilityRole={onRow ? 'button' : undefined} onPress={onRow ? () => onRow(r) : undefined} className={cn('flex-row items-center py-2', k < rows.length - 1 && 'border-b border-[#F1F2F4]')}>
              {columns.map((c, i) => (
                <View key={c.title || i} className={cn('min-w-0 pr-2', i === 0 && 'pl-3', i === last && 'items-end pr-3')} style={{ flex: c.flex ?? 1 }}>
                  {cellNode(c.cell(r))}
                </View>
              ))}
            </Pressable>
          ))}
        </View>
      </ScrollView>
    );
  }

  const middle = columns.slice(1, -1).filter((c) => c.card !== false);
  return (
    <Grid
      className="p-2"
      items={rows}
      cols={width >= 768 ? 2 : 1}
      gap={10}
      render={(r) => (
        <Pressable accessibilityRole={onRow ? 'button' : undefined} onPress={onRow ? () => onRow(r) : undefined} className="flex-1 rounded-[12px] border border-[#EEF0F3] bg-white p-3">
          <View className="flex-row items-start justify-between gap-2">
            <View className="min-w-0 shrink">{cellNode(columns[0].cell(r))}</View>
            {cellNode(columns[last].cell(r))}
          </View>
          <View className="mt-2 flex-row flex-wrap" style={{ rowGap: 6 }}>
            {middle.map((c) => (
              <View key={c.title} className="w-1/2 min-w-0 pr-3">
                <Text className="text-[11px] text-muted">{c.title}</Text>
                {cellNode(c.cell(r))}
              </View>
            ))}
          </View>
        </Pressable>
      )}
    />
  );
}
