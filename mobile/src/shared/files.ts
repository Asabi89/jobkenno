/**
 * Hands a small text file to the user: downloaded in the browser, offered through the share sheet on iOS / Android
 * (save to Files, open in the calendar…). Resolves false when the device cannot share.
 */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

export async function saveTextFile(filename: string, text: string, mimeType: string, options: { uti?: string; dialogTitle?: string } = {}) {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: `${mimeType};charset=utf-8` }));
    Object.assign(document.createElement('a'), { href: url, download: filename }).click();
    URL.revokeObjectURL(url);
    return true;
  }
  if (!(await Sharing.isAvailableAsync())) return false;
  const file = new File(Paths.cache, filename);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  await Sharing.shareAsync(file.uri, { mimeType, UTI: options.uti, dialogTitle: options.dialogTitle });
  return true;
}
