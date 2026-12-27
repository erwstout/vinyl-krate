import { ActivityIndicator, Pressable, type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import { Icon, type IconName } from "./Icon.tsx";
import { Text } from "./Text.tsx";
import { color, radius } from "./tokens.ts";

/** The colors of each kind of button. A line around it means it has no color of its own. */
const variants = {
  /** The one thing to do on a screen. */
  primary: { background: color.accent, ink: color.onAccent, line: undefined },
  secondary: { background: color.surface, ink: color.text, line: undefined },
  quiet: { background: undefined, ink: color.text, line: color.line },
  /** On orange or off-white. */
  dark: { background: color.background, ink: color.text, line: undefined },
  darkQuiet: { background: undefined, ink: color.background, line: color.background },
} as const;

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: keyof typeof variants;
  icon?: IconName;
  /** Shows a spinner and ignores presses. */
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({ label, onPress, variant = "primary", icon, busy = false, disabled = false, style }: ButtonProps) {
  const { background, ink, line } = variants[variant];
  return (
    <Pressable
      role="button"
      aria-label={label}
      aria-busy={busy}
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background },
        line !== undefined && { borderWidth: 1.5, borderColor: line },
        (pressed || disabled) && styles.faded,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={ink} />
      ) : (
        <>
          {icon && <Icon name={icon} size={20} strokeWidth={2} color={ink} />}
          <Text style={[styles.label, { color: ink }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: "row", gap: 9, minHeight: 52, paddingHorizontal: 16, borderRadius: radius.button, alignItems: "center", justifyContent: "center" },
  faded: { opacity: 0.7 },
  label: { fontWeight: "600", textAlign: "center", flexShrink: 1 },
});
