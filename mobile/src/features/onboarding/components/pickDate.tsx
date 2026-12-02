import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, View } from 'react-native';

/** yyyy-mm-dd (value of an <input type="date">) ↔ Date, in local time. */
export const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromIso = (s: string) => (s ? new Date(`${s}T00:00:00`) : new Date());
/** toLocaleDateString('fr-FR') → dd/mm/yyyy */
export const frDate = (s: string) => {
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
};

/**
 * Opens the platform date picker (prototype: <input type="date"> + showPicker()).
 * Web: a temporary date input; Android: the system dialog. Returns false on iOS, where the caller shows <InlineDatePicker>.
 */
export function openDatePicker(value: string, onPick: (iso: string) => void) {
  if (Platform.OS === 'web') {
    const input = document.createElement('input');
    input.type = 'date';
    input.value = value;
    Object.assign(input.style, { position: 'fixed', opacity: '0', pointerEvents: 'none', left: '0', top: '0' });
    document.body.appendChild(input);
    input.addEventListener('change', () => input.value && onPick(input.value));
    input.addEventListener('blur', () => input.remove());
    input.showPicker?.();
    return true;
  }
  if (Platform.OS === 'android') {
    DateTimePickerAndroid.open({ value: fromIso(value), mode: 'date', onChange: (e, d) => e.type === 'set' && d && onPick(toIso(d)) });
    return true;
  }
  return false;
}

/** iOS calendar shown under the options until a date is chosen. */
export function InlineDatePicker({ value, onPick }: { value: string; onPick: (iso: string) => void }) {
  return (
    <View className="mt-2 rounded-[14px] border border-line bg-white">
      <DateTimePicker value={fromIso(value)} mode="date" display="inline" locale="fr-FR" onChange={(_, d) => d && onPick(toIso(d))} />
    </View>
  );
}

/**
 * Month picker (prototype: <input type="month">, value yyyy-mm). Web: a temporary month input; Android: the system
 * date dialog, day dropped. Returns false on iOS, where the caller shows <InlineDatePicker> and keeps yyyy-mm.
 */
export function openMonthPicker(value: string, onPick: (ym: string) => void) {
  if (Platform.OS === 'web') {
    const input = document.createElement('input');
    input.type = 'month';
    input.value = value;
    Object.assign(input.style, { position: 'fixed', opacity: '0', pointerEvents: 'none', left: '0', top: '0' });
    document.body.appendChild(input);
    input.addEventListener('change', () => input.value && onPick(input.value));
    input.addEventListener('blur', () => input.remove());
    input.showPicker?.();
    return true;
  }
  return openDatePicker(value ? `${value}-01` : '', (iso) => onPick(iso.slice(0, 7)));
}
