import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';

import { publicSiteOrigin } from '@/shared/api';

const TECH_LOGO_PATH = /^https:\/\/back\.ekenno\.com(\/static\/tech_logos\/[\w-]+\.svg)$/;

export function SkillLogo({ url, size, fallback = null }: { url?: string | null; size: number; fallback?: ReactNode }) {
  const [unavailable, setUnavailable] = useState<string>();
  const path = url?.match(TECH_LOGO_PATH)?.[1];
  const uri = path ? `${publicSiteOrigin()}${path}` : url;

  if (!uri || uri === unavailable) return fallback;

  return (
    <Image
      source={{ uri }}
      style={{ width: size, height: size }}
      contentFit="contain"
      cachePolicy="memory-disk"
      accessible={false}
      onError={() => setUnavailable(uri)}
    />
  );
}
