import { Pressable, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { Text } from './Text';

/** Brand marks copied verbatim from the prototype (frontend/js/components/forms.js › BRAND). */
const BRAND = {
  google:
    '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A12 12 0 0 1 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>',
  apple:
    '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="20" viewBox="0 0 384 470"><path fill="#111" d="M318.7 250.6c-.3-35.8 16-62.8 48.9-82.8-18.4-26.3-46.2-40.8-82.9-43.6-34.8-2.7-72.8 20.3-86.7 20.3-14.7 0-48.4-19.3-74.8-19.3C68.7 126 10 168.7 10 255.7c0 25.7 4.7 52.2 14.1 79.6 12.5 36 57.8 124.3 105 122.8 24.7-.6 42.1-17.5 74.2-17.5 31.1 0 47.3 17.5 74.8 17.5 47.6-.7 88.5-80.9 100.4-117-63.9-30.1-59.8-88.2-59.8-90.5zM263.3 90.1C290 58.4 287.6 29.5 286.8 19c-23.6 1.4-50.9 16.1-66.5 34.2-17.1 19.4-27.2 43.4-25 70.4 25.5 2 48.8-11.1 68-33.5z"/></svg>',
  linkedin:
    '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"><rect width="24" height="24" rx="4" fill="#0A66C2"/><path fill="#fff" d="M7.1 9.6H4.8V19h2.3V9.6zM6 5a1.4 1.4 0 1 0 0 2.8A1.4 1.4 0 0 0 6 5zm13.2 8.5c0-2.6-.6-4.1-3.5-4.1-1.4 0-2.3.7-2.7 1.4V9.6h-2.2V19h2.3v-4.7c0-1.2.2-2.4 1.8-2.4 1.5 0 1.6 1.4 1.6 2.5V19h2.3l.4-5.5z"/></svg>',
} as const;

/** The provider brand SVGs, keyed by lowercase name (for the OAuth consent screen). */
export const PROVIDER_SVG = BRAND;
export type SocialProvider = 'Google' | 'Apple' | 'LinkedIn';

const PROVIDERS: [keyof typeof BRAND, SocialProvider][] = [
  ['google', 'Google'],
  ['apple', 'Apple'],
  ['linkedin', 'LinkedIn'],
];

/** Google / Apple / LinkedIn buttons, 3 columns (prototype socialButtons()). */
export function SocialButtons({ onPress }: { onPress?: (provider: SocialProvider) => void }) {
  return (
    <View className="flex-row gap-2.5">
      {PROVIDERS.map(([key, label]) => (
        <Pressable
          key={key}
          accessibilityRole="button"
          accessibilityLabel={`Continuer avec ${label}`}
          onPress={() => onPress?.(label)}
          className="h-[42px] flex-1 flex-row items-center justify-center gap-2 rounded-[12px] border border-line bg-white"
        >
          <SvgXml xml={BRAND[key]} width={key === 'apple' ? 18 : 20} height={20} />
          <Text className="text-[13.5px] font-medium">{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
