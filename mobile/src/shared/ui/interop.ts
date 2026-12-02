/**
 * NativeWind only turns `className` into styles for React Native's own components. On the web the classes
 * still reach the DOM as CSS, so a third-party component looks right there and gets no style at all on
 * iOS / Android (an expo-image <Image className="h-[205px] w-full"> had no size: invisible illustrations).
 * Every third-party component styled with className must be registered here — native only: on the web the
 * registration replaced the `style` given next to className (company logos sized by style collapsed to 0 px).
 */
import { Image } from 'expo-image';
import { cssInterop } from 'nativewind';
import { Platform } from 'react-native';

if (Platform.OS !== 'web') cssInterop(Image, { className: 'style' });
