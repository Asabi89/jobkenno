import type { ReactNode } from 'react';
import { View } from 'react-native';

/**
 * CSS `grid grid-cols-N gap-X`: rows of N equal cells, cells of a row stretched to the same height,
 * missing cells of the last row left empty.
 */
export function Grid<T>({ items, cols, gap, render, className = '' }: { items: T[]; cols: number; gap: number; render: (item: T, i: number) => ReactNode; className?: string }) {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
  return (
    <View className={className} style={{ gap }}>
      {rows.map((row, r) => (
        <View key={r} className="flex-row" style={{ gap }}>
          {Array.from({ length: cols }, (_, c) => (
            <View key={c} className="min-w-0 flex-1">
              {c < row.length ? render(row[c], r * cols + c) : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
