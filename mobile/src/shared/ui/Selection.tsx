import { Pressable, View } from 'react-native';

import { Icon } from './Icon';

/** .check-dot — round selection mark (prototype checkDot(on): 13 px check, stroke 3.4). */
export function CheckDot({ on }: { on: boolean }) {
  return (
    <View className={`h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-[1.5px] ${on ? 'border-brand bg-brand' : 'border-[#CDD1D8] bg-white'}`}>
      {on && <Icon name="check" size={13} strokeWidth={3.4} />}
    </View>
  );
}

/** .checkbox — square selection mark (prototype: check h-3.5 w-3.5, stroke 3). */
export function Checkbox({ on }: { on: boolean }) {
  return (
    <View className={`h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[6px] border-[1.5px] ${on ? 'border-brand bg-brand' : 'border-[#B9BEC7] bg-white'}`}>
      {on && <Icon name="check" size={14} strokeWidth={3} />}
    </View>
  );
}

/** .toggle — 48×28 switch, 22 px knob, translateX(20px) when on (the prototype draws the knob with ::after). */
export function Toggle({ on, onChange, label }: { on: boolean; onChange?: (on: boolean) => void; label?: string }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      onPress={() => onChange?.(!on)}
      className={`h-[28px] w-[48px] shrink-0 justify-center rounded-full ${on ? 'bg-brand' : 'bg-[#D7DBE1]'}`}
    >
      <View
        className="absolute left-[3px] h-[22px] w-[22px] rounded-full bg-white"
        style={{ transform: [{ translateX: on ? 20 : 0 }], boxShadow: '0 1px 3px 0 rgba(0,0,0,0.1), 0 1px 2px -1px rgba(0,0,0,0.1)' }}
      />
    </Pressable>
  );
}
