import type { ComponentProps } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useTheme } from './theme';

export function Action({ label, onPress, disabled = false, secondary = false, selected }: {
  label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; selected?: boolean;
}) {
  const { styles } = useTheme();
  return <Pressable
    accessibilityRole="button" accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
    style={[secondary ? styles.secondaryButton : styles.button, disabled && styles.disabled]}
  >
    <Text style={secondary ? styles.secondaryLabel : styles.buttonLabel}>{label}</Text>
  </Pressable>;
}

export function Field({ label, ...props }: ComponentProps<typeof TextInput> & { label: string }) {
  const { styles, subdued } = useTheme();
  return <View>
    <Text style={styles.label}>{label}</Text>
    <TextInput {...props} accessibilityLabel={label} style={styles.input} placeholderTextColor={subdued} />
  </View>;
}
