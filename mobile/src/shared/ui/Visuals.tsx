import { Image, type ImageSource } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Logo } from './Logo';
import { Text } from './Text';
import { typo } from './typo';

/** Circular match gauge (prototype matchRing): grey-green track, green arc, value in Satoshi Black at 27 % of the size. */
/** Couleur d'un score de compatibilité : rouge < 25, jaune 25–59, vert ≥ 60 (anneau + piste claire + puce). */
export function matchColor(v: number): { color: string; track: string; soft: string } {
  if (v < 25) return { color: '#E5484D', track: '#F6D4D5', soft: '#FDECEC' };
  if (v < 60) return { color: '#E8A800', track: '#F6E6B8', soft: '#FFF7DE' };
  return { color: '#16A34A', track: '#CDEBD8', soft: '#E4F7EA' };
}

export function MatchRing({ value, size = 96, stroke = 9, label = '' }: { value: number; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const { color, track } = matchColor(value);
  return (
    <View style={{ width: size, height: size }} className="shrink-0">
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(c * value) / 100} ${c}`} />
      </Svg>
      <View className="absolute inset-0 items-center justify-center">
        <Text className="font-display font-black" style={{ fontSize: size * 0.27, lineHeight: size * 0.27 }}>
          {value}%
        </Text>
        {label ? <Text className="mt-0.5 text-center text-[10px] leading-tight text-muted">{label}</Text> : null}
      </View>
    </View>
  );
}

/** Signed-out stand-in for a match score (prototype matchLocked). */
export function MatchLocked({ compact = false, onSignup, onLogin }: { compact?: boolean; onSignup?: () => void; onLogin?: () => void }) {
  return (
    <View className={`flex-row items-center gap-4 rounded-[18px] bg-brand-softer ${compact ? 'p-3' : 'p-4'}`}>
      <View className={`${compact ? 'h-14 w-14' : 'h-[84px] w-[84px]'} shrink-0 items-center justify-center rounded-full border-[7px] border-brand/30 bg-white`}>
        <Icon name="lock-keyhole" size={compact ? 20 : 28} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className={`font-display ${compact ? 'text-[14px]' : 'text-[16px]'} font-bold`}>Votre % de match ?</Text>
        <Text className="mt-0.5 text-[13px] leading-snug text-muted">
          {compact ? 'Créez un compte pour le découvrir.' : 'Créez un compte : Kenno compare votre profil à cette offre et vous explique pourquoi elle vous correspond.'}
        </Text>
        <View className="mt-2 flex-row flex-wrap items-center gap-x-3 gap-y-1.5">
          <Button variant="pill" className="h-9 px-4" onPress={onSignup}>
            Créer mon compte
          </Button>
          <UnderlinedLink label="Se connecter" onPress={onLogin} />
        </View>
      </View>
    </View>
  );
}

/** Signed-in stand-in when the profile isn't complete enough for the backend to compute a real match. */
export function MatchIncomplete({ compact = false, onComplete }: { compact?: boolean; onComplete?: () => void }) {
  return (
    <View className={`flex-row items-center gap-4 rounded-[18px] bg-brand-softer ${compact ? 'p-3' : 'p-4'}`}>
      <View className={`${compact ? 'h-14 w-14' : 'h-[84px] w-[84px]'} shrink-0 items-center justify-center rounded-full border-[7px] border-brand/30 bg-white`}>
        <Icon name="file-user" size={compact ? 20 : 28} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className={`font-display ${compact ? 'text-[14px]' : 'text-[16px]'} font-bold`}>Votre % de match ?</Text>
        <Text className="mt-0.5 text-[13px] leading-snug text-muted">
          {compact
            ? 'Complétez votre profil pour le calculer.'
            : 'Complétez votre profil : Kenno compare vos compétences, votre expérience et vos préférences à cette offre.'}
        </Text>
        <View className="mt-2 flex-row flex-wrap items-center gap-x-3 gap-y-1.5">
          <Button variant="pill" className="h-9 px-4" onPress={onComplete}>
            Compléter mon profil
          </Button>
        </View>
      </View>
    </View>
  );
}

/**
 * Text link with the prototype's yellow underline (underline decoration-brand decoration-2 underline-offset-4).
 * Native text decoration has no thickness / offset, so the line is drawn as a 2 px bar 4 px below the text.
 */
export function UnderlinedLink({ label, onPress, className = 'text-[13px] font-semibold' }: { label: string; onPress?: () => void; className?: string }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress}>
      <Text className={className}>{label}</Text>
      {/* Out of the flow, like a CSS text decoration: it never changes the link's height. */}
      <View pointerEvents="none" className="absolute inset-x-0 h-[2px] rounded-full bg-brand" style={{ bottom: -2 }} />
    </Pressable>
  );
}

export type Company = { name: string; logo?: ImageSource | number };

/** Company logo (prototype companyLogo): image, or the Kenno bear mark on a soft tile when no logo is available. */
export function CompanyLogo({ company, size = 52, rounded = 'rounded-xl', fallback }: { company?: Company | null; size?: number; rounded?: string; fallback?: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (company?.logo && !failed) {
    return (
      <Image
        source={company.logo}
        accessibilityLabel={company.name}
        contentFit="contain"
        onError={() => setFailed(true)}
        className={`${rounded} shrink-0 bg-white`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <View className={`${rounded} shrink-0 items-center justify-center bg-brand-softer`} style={{ width: size, height: size }}>
      {fallback ?? <Logo mark size={Math.round(size * 0.66)} />}
    </View>
  );
}

export type Tech = { label: string; img?: ImageSource | number; bg?: string; color?: string };

/** Technology logo (prototype techIcon): cropped image, or a coloured text badge. */
export function TechIcon({ tech, size = 26 }: { tech: Tech; size?: number }) {
  if (tech.img) return <Image source={tech.img} contentFit="contain" className="shrink-0 rounded-md" style={{ width: size, height: size }} />;
  return (
    <View className="shrink-0 items-center justify-center rounded-md" style={{ width: size, height: size, backgroundColor: tech.bg }}>
      <Text className="text-[10px] font-black" style={{ color: tech.color }}>
        {tech.label}
      </Text>
    </View>
  );
}

/** Application statuses (labels + colours from mockup #21, prototype status.js). */
export const STATUS = {
  sent: { label: 'Envoyée', icon: 'send', border: '#B9D2FB', color: '#2F7BEA' },
  in_progress: { label: 'En cours', icon: 'clock-3', border: '#B9D2FB', color: '#2F7BEA' },
  interview: { label: 'Entretien', icon: 'calendar', border: '#A8DDBA', color: '#16A34A' },
  rejected: { label: 'Refusée', icon: 'circle-x', border: '#F5B5B7', color: '#E5484D' },
  external_pending: { label: 'À finaliser', icon: 'external-link', border: '#F7D27A', color: '#B7791F' },
} as const satisfies Record<string, { label: string; icon: IconName; border: string; color: string }>;

export type ApplicationStatus = keyof typeof STATUS;

/** .status-pill */
export function StatusPill({ status }: { status: ApplicationStatus }) {
  const s = STATUS[status] ?? STATUS.sent;
  return (
    <View className="h-7 flex-row items-center gap-1 self-start rounded-full border bg-white px-2.5" style={{ borderColor: s.border }}>
      <Icon name={s.icon} size={14} strokeWidth={2.2} color={s.color} />
      <Text className="text-[11.5px] font-semibold" style={{ color: s.color }}>
        {s.label}
      </Text>
    </View>
  );
}

/** Two-tone display title: black line(s) + yellow line(s) (prototype twoToneTitle). */
export function TwoToneTitle({ black, yellow, size = 30 }: { black: ReactNode; yellow: ReactNode; size?: number }) {
  // .h-display: leading 1.05 and tracking -0.02em of the given size.
  const heading = { fontSize: size, lineHeight: size * 1.05, letterSpacing: size * -0.02 };
  return (
    <Text accessibilityRole="header" className={typo.display} style={heading}>
      {black}
      {'\n'}
      <Text className={`${typo.display} text-brand`} style={heading}>
        {yellow}
      </Text>
    </Text>
  );
}

/** Page title block of inner screens: H1 + subtitle (prototype pageHeading). */
export function PageHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View className="px-5">
      <Text accessibilityRole="header" className={typo.page}>
        {title}
      </Text>
      {subtitle ? <Text className="mt-1.5 text-[14px] leading-snug text-muted">{subtitle}</Text> : null}
    </View>
  );
}
