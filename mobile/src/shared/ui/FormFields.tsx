/**
 * Profile form fields (prototype p22-informations.js): label + `.field-outline` (46 px, white, 12 px corners,
 * light border, 18 px muted icon, 14 px text), focus ring-2 yellow, error ring-1 red with the message under it.
 * SelectField replaces the prototype's <select class="appearance-none"> + chevron: same field, the options open
 * in a list under it.
 */
import { useState, type ReactNode, type Ref } from 'react';
import { Pressable, ScrollView, TextInput, View, type TextInputProps, type TextInputInstance } from 'react-native';

import { colors, useColors } from '@/shared/theme/tokens';

import { cn } from './cn';
import { Icon, type IconName } from './Icon';
import { Text, inputStyle } from './Text';
import { typo } from './typo';

/** <label class="mb-1 block text-[12px] font-semibold"> */
export function FieldLabel({ children }: { children: ReactNode }) {
  return <Text className="mb-1 text-[12px] font-semibold">{children}</Text>;
}

/** Ring of .field-outline: focus (2 px yellow) wins over error (1 px red). */
const ring = (focused: boolean, error?: string) =>
  focused ? `0 0 0 2px ${colors.brand.DEFAULT}` : error ? `0 0 0 1px ${colors.danger.DEFAULT}` : undefined;

type OutlineProps = TextInputProps & {
  label?: string;
  icon?: IconName;
  /** Content between the icon and the input (e.g. « 🇫🇷 +33 »). */
  prefix?: ReactNode;
  error?: string;
  disabled?: boolean;
  /** Field box classes (height, padding, gap overrides). */
  className?: string;
  /** Error line classes (e.g. an indent). */
  errorClassName?: string;
  ref?: Ref<TextInputInstance>;
};

export function OutlineField({ label, icon, prefix, error, disabled = false, className = '', errorClassName = '', ref, onFocus, onBlur, ...input }: OutlineProps) {
  const [focused, setFocused] = useState(false);
  const palette = useColors();
  return (
    <View className="min-w-0">
      {label ? <FieldLabel>{label}</FieldLabel> : null}
      <View
        className={cn('h-[46px] w-full flex-row items-center gap-2.5 rounded-[12px] border border-line px-3.5', disabled ? 'bg-field' : 'bg-white', className)}
        style={{ boxShadow: ring(focused, error) }}
      >
        {icon && <Icon name={icon} size={18} color={palette.muted} />}
        {prefix}
        <TextInput
          ref={ref}
          editable={!disabled}
          placeholderTextColor={palette.muted}
          accessibilityLabel={label}
          className={cn('h-full min-w-0 flex-1 text-[14px]', disabled ? 'text-muted' : 'text-ink')}
          style={inputStyle()}
          onFocus={(e) => (setFocused(true), onFocus?.(e))}
          onBlur={(e) => (setFocused(false), onBlur?.(e))}
          {...input}
        />
      </View>
      {error ? <Text className={cn(typo.error, errorClassName)}>{error}</Text> : null}
    </View>
  );
}

/** md: .field-outline (46 px, 14 px text); sm: its h-10 variant at 12.5 px (p31); xs: a bare <select> h-9, 10 px corners, 12 px (p30). */
type Size = 'md' | 'sm' | 'xs';
const BOX: Record<Size, string> = { md: 'h-[46px] rounded-[12px] px-3.5', sm: 'h-10 rounded-[12px] px-3.5', xs: 'h-9 rounded-[10px] px-2.5' };
const TEXT: Record<Size, string> = { md: 'text-[14px]', sm: 'text-[12.5px]', xs: 'text-[12px]' };

/** A field that is not typed into (date, select): same box, pressable. */
export function PressField({ label, icon, left, value, placeholder, right, onPress, error, expanded, size = 'md' }: { label?: string; icon?: IconName; left?: ReactNode; value: string; placeholder?: string; right?: ReactNode; onPress: () => void; error?: string; expanded?: boolean; size?: Size }) {
  const palette = useColors();
  return (
    <View className="min-w-0">
      {label ? <FieldLabel>{label}</FieldLabel> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ? [label, value].filter(Boolean).join(', ') : value || placeholder}
        accessibilityState={{ expanded }}
        onPress={onPress}
        className={cn('w-full flex-row items-center gap-2.5 border border-line bg-white', BOX[size])}
        style={{ boxShadow: ring(false, error) }}
      >
        {icon && <Icon name={icon} size={18} color={palette.muted} />}
        {left}
        <Text numberOfLines={1} className={cn('min-w-0 flex-1', TEXT[size], !value && 'text-faint')}>
          {value || placeholder}
        </Text>
        {right}
      </Pressable>
      {error ? <Text className={typo.error}>{error}</Text> : null}
    </View>
  );
}

/** <select> in a .field-outline: value + chevron, options listed under the field. */
export function SelectField({ label, icon, left, value, options, onChange, placeholder, searchable = false, size = 'md' }: { label?: string; icon?: IconName; left?: ReactNode; value: string; options: string[]; onChange: (v: string) => void; placeholder?: string; searchable?: boolean; size?: Size }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const visible = searchable ? options.filter((option) => normalize(option).includes(normalize(query.trim()))) : options;
  return (
    <View className="min-w-0">
      <PressField
        label={label}
        icon={icon}
        left={left}
        value={value}
        placeholder={placeholder}
        size={size}
        expanded={open}
        onPress={() => { setOpen(!open); setQuery(''); }}
        right={<Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} strokeWidth={2.2} />}
      />
      {open && (
        <View className="mt-1 rounded-[12px] border border-line bg-white">
          {searchable && <OutlineField accessibilityLabel="Rechercher une option" placeholder="Rechercher…" value={query} onChangeText={setQuery} />}
          <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" className="max-h-56" contentContainerClassName="py-1">
          {!visible.length && <Text className="px-3.5 py-2 text-muted">Aucune option disponible.</Text>}
          {visible.map((o) => {
            const on = o === value;
            return (
              <Pressable
                key={o}
                accessibilityRole="menuitem"
                accessibilityState={{ selected: on }}
                onPress={() => (onChange(o), setOpen(false))}
                className={cn('min-h-10 justify-center px-3.5 py-2', on && 'bg-brand-softer')}
              >
                <Text className={cn('text-[13.5px]', on && 'font-semibold')}>{o}</Text>
              </Pressable>
            );
          })}
          </ScrollView>
        </View>
      )}
    </View>
  );
}
