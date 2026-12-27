import { ActivityIndicator, Pressable, StyleSheet } from "react-native";
import { Text } from "./Text.tsx";
import { color, radius } from "./tokens.ts";

export interface ButtonProps {
  label: string;
  onPress: () => void;
  /** primary: the one thing to do on a screen. */
  variant?: "primary" | "quiet";
  /** Shows a spinner and ignores presses. */
  busy?: boolean;
}

export function Button({ label, onPress, variant = "primary", busy = false }: ButtonProps) {
  const ink = variant === "primary" ? color.onAccent : color.text;
  return (
    <Pressable
      role="button"
      aria-label={label}
      aria-busy={busy}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.button, variant === "primary" ? styles.primary : styles.quiet, pressed && styles.pressed]}
    >
      {busy ? <ActivityIndicator color={ink} /> : <Text style={[styles.label, { color: ink }]}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 52, paddingHorizontal: 20, borderRadius: radius.button, alignItems: "center", justifyContent: "center" },
  primary: { backgroundColor: color.accent },
  quiet: { borderWidth: 1, borderColor: color.line },
  pressed: { opacity: 0.75 },
  label: { fontWeight: "600", textAlign: "center" },
});
