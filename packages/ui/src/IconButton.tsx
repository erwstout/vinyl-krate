import { Pressable, type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import { Icon, type IconName } from "./Icon.tsx";

export interface IconButtonProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** For one that switches something on and off. */
  pressed?: boolean;
  color?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function IconButton({ icon, label, onPress, pressed, color, disabled = false, style }: IconButtonProps) {
  return (
    <Pressable
      role="button"
      aria-label={label}
      aria-selected={pressed}
      disabled={disabled}
      onPress={onPress}
      style={(state) => [styles.button, style, (state.pressed || disabled) && styles.faded]}
    >
      <Icon name={icon} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  faded: { opacity: 0.6 },
});
