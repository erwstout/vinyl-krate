import { StyleSheet, TextInput, type TextInputProps, View } from "react-native";
import { Text } from "./Text.tsx";
import { color, font, radius, space } from "./tokens.ts";

export interface TextFieldProps extends Omit<TextInputProps, "style"> {
  label: string;
  /** What is wrong with the value, if anything. */
  error?: string | null;
}

export function TextField({ label, error, ...props }: TextFieldProps) {
  return (
    <View style={styles.field}>
      <Text variant="label">{label}</Text>
      <TextInput
        aria-label={label}
        placeholderTextColor={color.textMuted}
        selectionColor={color.accent}
        {...props}
        style={[styles.input, props.multiline && styles.multiline]}
      />
      {error ? (
        <Text variant="small" tone="danger" role="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.s },
  input: {
    minHeight: 52,
    paddingHorizontal: 16,
    borderRadius: radius.field,
    backgroundColor: color.surface,
    color: color.text,
    fontFamily: font.body,
    fontSize: 16,
  },
  multiline: { minHeight: 96, paddingVertical: 14, textAlignVertical: "top" },
});
