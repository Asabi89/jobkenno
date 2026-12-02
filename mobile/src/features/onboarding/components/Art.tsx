import { useId } from 'react';
import { View } from 'react-native';
import Svg, { Defs, Image as SvgImage, Mask, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

/**
 * Illustration with `object-contain mix-blend-multiply [mask-image:radial-gradient(closest-side,#000_<fade>%,transparent)]`:
 * the edges fade out on an ellipse touching the box sides, and the white background melts into the tile colour.
 * The mask is an SVG ellipse gradient relative to its box (same technique as HeroPattern, works on web and native).
 */
export function FadedArt({ source, width, height, fade }: { source: number; width: number; height: number; fade: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <View style={{ width, height, mixBlendMode: 'multiply' }}>
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id={`g${id}`} cx="50%" cy="50%" r="50%">
            <Stop offset={fade} stopColor="#fff" stopOpacity={1} />
            <Stop offset={1} stopColor="#fff" stopOpacity={0} />
          </RadialGradient>
          <Mask id={`m${id}`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
            <Rect x={0} y={0} width={width} height={height} fill={`url(#g${id})`} />
          </Mask>
        </Defs>
        <SvgImage href={source} x={0} y={0} width={width} height={height} preserveAspectRatio="xMidYMid meet" mask={`url(#m${id})`} />
      </Svg>
    </View>
  );
}

/**
 * Icon blob of the extra job domains: 42 px with `rounded-[40%_60%_55%_45%/50%_45%_55%_50%]`
 * (elliptical corners, which React Native's borderRadius cannot draw).
 */
export function Blob({ size = 42, color, children }: { size?: number; color: string; children: React.ReactNode }) {
  const s = size / 42;
  const d = `M${16.8 * s} 0A${25.2 * s} ${18.9 * s} 0 0 1 ${42 * s} ${18.9 * s}A${23.1 * s} ${23.1 * s} 0 0 1 ${18.9 * s} ${42 * s}A${18.9 * s} ${21 * s} 0 0 1 0 ${21 * s}A${16.8 * s} ${21 * s} 0 0 1 ${16.8 * s} 0Z`;
  return (
    <View className="items-center justify-center" style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Path d={d} fill={color} />
      </Svg>
      {children}
    </View>
  );
}
