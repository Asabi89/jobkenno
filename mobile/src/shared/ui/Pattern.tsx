import { View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, Ellipse, Mask, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';

const HEIGHT = 420;

/**
 * Home background pattern, ≥ 768 px (prototype p07 › PATTERN_TILE + PATTERN_MASK):
 * 56 px tile of tiny outlined shapes (#E3AC00), opacity 0.6, 420 px high, visible at the top right and
 * top left only — CSS mask « radial-gradient(ellipse 46% 100% at 100% 0% / 0% 0%, #000 22%, transparent 76%) ».
 * The mask is drawn as two ellipses (46 % of the width × 100 % of the height, centred on the top corners), each filled
 * with a radial gradient relative to its own box: such a gradient follows the ellipse, exactly like the CSS one.
 */
export function HeroPattern() {
  // Full window width (the decoration spans the page), known from the first frame.
  const { width } = useWindowDimensions();
  const rx = width * 0.46;
  return (
    <View pointerEvents="none" className="absolute inset-x-0 top-0" style={{ height: HEIGHT, opacity: 0.6 }}>
      {width > 0 && (
        <Svg width={width} height={HEIGHT}>
          <Defs>
            <Pattern id="kenno-tile" patternUnits="userSpaceOnUse" width={56} height={56}>
              <Path d="M8 5v6M5 8h6" stroke="#E3AC00" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <Circle cx={36} cy={10} r={2.6} stroke="#E3AC00" strokeWidth={1.3} fill="none" />
              <Path d="M22 30l4 7h-8z" stroke="#E3AC00" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <Rect x={6} y={42} width={4.5} height={4.5} rx={0.8} transform="rotate(45 8.25 44.25)" stroke="#E3AC00" strokeWidth={1.3} fill="none" />
              <Circle cx={46} cy={40} r={1.4} fill="#E3AC00" />
              <Path d="M46 20l2 2M48 20l-2 2" stroke="#E3AC00" strokeWidth={1.3} strokeLinecap="round" fill="none" />
            </Pattern>
            {/* Stops at 22 % and 76 % of the ellipse radius (r = 0.5 of the ellipse's box). */}
            <RadialGradient id="kenno-fade" cx="0.5" cy="0.5" r="0.5">
              <Stop offset="0.22" stopColor="#fff" stopOpacity={1} />
              <Stop offset="0.76" stopColor="#fff" stopOpacity={0} />
              <Stop offset="1" stopColor="#fff" stopOpacity={0} />
            </RadialGradient>
            <Mask id="kenno-corners" maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={HEIGHT}>
              <Ellipse cx={width} cy={0} rx={rx} ry={HEIGHT} fill="url(#kenno-fade)" />
              <Ellipse cx={0} cy={0} rx={rx} ry={HEIGHT} fill="url(#kenno-fade)" />
            </Mask>
          </Defs>
          <Rect x={0} y={0} width={width} height={HEIGHT} fill="url(#kenno-tile)" mask="url(#kenno-corners)" />
        </Svg>
      )}
    </View>
  );
}
