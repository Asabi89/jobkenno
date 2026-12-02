import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { api } from '@/shared/api/client';

import { OutlineField } from './FormFields';
import { Text } from './Text';

type Suggestion = { place_id: string; label: string; name: string };

export function CityField({ country, value, onChange, label, error }: {
  country?: string;
  value: string;
  onChange: (value: string) => void;
  label: string;
  error?: string;
}) {
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<{ query: string; options: Suggestion[]; unavailable?: boolean }>();
  const query = value.trim();
  const key = `${country}:${query}`;
  useEffect(() => {
    if (!searching || !country || query.length < 2) return;
    const request = new AbortController();
    const timer = setTimeout(() => {
      api.get<Suggestion[]>('/catalog/cities/suggestions/', { q: query, country }, { signal: request.signal })
        .then((options) => { if (!request.signal.aborted) setResults({ query: key, options }); })
        .catch(() => { if (!request.signal.aborted) setResults({ query: key, options: [], unavailable: true }); });
    }, 350);
    return () => { clearTimeout(timer); request.abort(); };
  }, [country, key, query, searching]);
  const current = searching && results?.query === key ? results : undefined;

  return (
    <View className="min-w-0">
      <OutlineField label={label} icon="map-pin" value={value} error={error} maxLength={100}
        onChangeText={(text) => { setSearching(true); onChange(text); }} />
      {current?.options.length ? (
        <View className="mt-1 rounded-[12px] border border-line bg-white py-1">
          {current.options.map((option) => (
            <Pressable key={option.place_id} accessibilityRole="button" className="min-h-10 justify-center px-3 py-2"
              onPress={() => { setSearching(false); onChange(option.name); }}>
              <Text>{option.label}</Text>
            </Pressable>
          ))}
          <Text numberOfLines={1} className="px-3 py-2 text-[12px] text-ink">Google Maps</Text>
        </View>
      ) : current && (
        <Text className="mt-1 text-[12px] text-muted">
          {current.unavailable ? 'Suggestions indisponibles. Vous pouvez saisir la ville.' : 'Aucune suggestion. Vous pouvez saisir la ville.'}
        </Text>
      )}
    </View>
  );
}
