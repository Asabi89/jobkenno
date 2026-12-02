import { useState, type ReactNode, type Ref } from 'react';
import { Pressable, TextInput, View, type TextInputProps, type TextInputInstance } from 'react-native';

import { useColors } from '@/shared/theme/tokens';

import { cn } from './cn';
import { Icon, type IconName } from './Icon';
import { Text, inputStyle } from './Text';
import { typo } from './typo';

/** .label */
export function Label({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <Text className={`${typo.label} ${className}`}>{children}</Text>;
}

/** .error-text (renders nothing without a message, like the prototype's hidden error line). */
export function FieldError({ message }: { message?: string }) {
  return message ? <Text className={typo.error}>{message}</Text> : null;
}

type FieldProps = TextInputProps & {
  /** .field (grey, 50 px) or .field-outline (white, bordered, 46 px). */
  outline?: boolean;
  /** Overrides the field height (the prototype's iconField({ height })). */
  height?: number;
  icon?: IconName;
  /** Password eye (the prototype's iconField({ reveal: true })). */
  reveal?: boolean;
  /** Error message: red ring + .error-text below. */
  error?: string;
  right?: ReactNode;
  className?: string;
  /** The input itself, e.g. to focus the first field in error (prototype showErrors). */
  ref?: Ref<TextInputInstance>;
};

/**
 * Form field of the prototype (.field / .field-outline + iconField()).
 * The focus ring (ring-2 ring-brand) and the error ring (ring-1 ring-danger) are drawn outside the box
 * like CSS rings, so they never shift the layout.
 */
export function Field({ outline = false, height, icon, reveal = false, error, right, className = '', secureTextEntry, onFocus, onBlur, ref, ...input }: FieldProps) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  const radius = outline ? 12 : 14;
  return (
    <View>
      <View
        className={cn('w-full flex-row items-center', outline ? 'h-[46px] gap-2.5 rounded-[12px] border border-line bg-white px-3.5' : 'h-[50px] gap-3 rounded-[14px] bg-field px-4', className)}
        style={height ? { height } : undefined}
      >
        {(focused || error) && (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: focused ? -2 : -1,
              left: focused ? -2 : -1,
              right: focused ? -2 : -1,
              bottom: focused ? -2 : -1,
              borderRadius: radius + (focused ? 2 : 1),
              borderWidth: focused ? 2 : 1,
              borderColor: focused ? colors.brand.DEFAULT : colors.danger.DEFAULT,
            }}
          />
        )}
        {icon && <Icon name={icon} size={21} strokeWidth={1.8} />}
        <TextInput
          ref={ref}
          className={`h-full min-w-0 flex-1 text-ink ${outline ? 'text-[14px]' : 'text-[15px]'}`}
          style={inputStyle()}
          placeholderTextColor={colors.muted}
          secureTextEntry={reveal ? hidden : secureTextEntry}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...input}
        />
        {reveal && (
          <Pressable onPress={() => setHidden((h) => !h)} accessibilityRole="button" accessibilityLabel={hidden ? 'Afficher le mot de passe' : 'Masquer le mot de passe'}>
            <Icon name={hidden ? 'eye-off' : 'eye'} size={21} strokeWidth={1.8} />
          </Pressable>
        )}
        {right}
      </View>
      <FieldError message={error} />
    </View>
  );
}
