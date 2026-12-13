import { StyleSheet, useColorScheme } from 'react-native';

const makeTheme = (dark: boolean) => {
  const text = dark ? '#f2f4f3' : '#162b26';
  const subdued = dark ? '#bac9c2' : '#4b655c';
  const background = dark ? '#152420' : '#f4f7f5';
  const card = dark ? '#20342d' : '#ffffff';
  const border = dark ? '#567065' : '#c9d8d0';
  const accent = dark ? '#9de4c0' : '#086242';
  const buttonText = dark ? '#0d3021' : '#ffffff';
  return {
    accent,
    subdued,
    styles: StyleSheet.create({
      screen: { flex: 1, backgroundColor: background },
      form: { padding: 20, gap: 18, width: '100%', maxWidth: 760, alignSelf: 'center' },
      card: { backgroundColor: card, borderColor: border, borderWidth: 1, borderRadius: 12, padding: 14, gap: 10 },
      title: { color: text, fontSize: 28, fontWeight: '700' },
      heading: { color: text, fontSize: 20, fontWeight: '600' },
      text: { color: text, fontSize: 16 },
      description: { color: subdued, fontSize: 15 },
      error: { color: dark ? '#ffc2ba' : '#a12121', fontSize: 16 },
      label: { color: text, fontSize: 16, fontWeight: '600' },
      input: { minHeight: 48, color: text, borderWidth: 1, borderColor: border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 16 },
      button: { backgroundColor: accent, minHeight: 44, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10, justifyContent: 'center' },
      buttonLabel: { color: buttonText, textAlign: 'center', fontSize: 16, fontWeight: '600' },
      secondaryButton: { minHeight: 44, borderRadius: 8, borderColor: border, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, justifyContent: 'center' },
      secondaryLabel: { color: accent, textAlign: 'center', fontSize: 16, fontWeight: '600' },
      disabled: { opacity: 0.5 },
      row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
    }),
  };
};

const light = makeTheme(false);
const dark = makeTheme(true);
export const useTheme = () => useColorScheme() === 'dark' ? dark : light;
