/**
 * Fonts of the prototype: Inter (body, 400–700) and Satoshi (headings, 500/700/900).
 * Native platforms register one family per weight, so each weight has its own name.
 *
 * Satoshi: original OTF files from Fontshare, unmodified (ITF Free Font License,
 * assets/fonts/Satoshi-LICENSE-FFL.txt — embedding in apps allowed; no conversion or editing of the files).
 */
// One import per weight: the package root would bundle all 18 Inter files (≈ 6 MB).
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';

export const FONT_FILES = {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Satoshi_500Medium: require('../../../assets/fonts/Satoshi-Medium.otf'),
  Satoshi_700Bold: require('../../../assets/fonts/Satoshi-Bold.otf'),
  Satoshi_900Black: require('../../../assets/fonts/Satoshi-Black.otf'),
};

/** Font family to use for a given Tailwind family + weight (used by the shared Text component). */
export const FAMILY = {
  sans: { 400: 'Inter_400Regular', 500: 'Inter_500Medium', 600: 'Inter_600SemiBold', 700: 'Inter_700Bold' },
  display: { 500: 'Satoshi_500Medium', 700: 'Satoshi_700Bold', 900: 'Satoshi_900Black' },
} as const;
