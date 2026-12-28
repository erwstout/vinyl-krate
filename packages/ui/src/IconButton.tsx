import { Pressable, type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import { Icon, type IconName } from "./Icon.tsx";

export interface IconButtonProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** For one that switches something on and off. */
  pressed?: boolean;
  color?: string;
  style?: StyleProp<ViewStyle>;
}

export function IconButton({ icon, label, onPress, pressed, color, style }: IconButtonProps) {
  return (
    <Pressable
      role="button"
      aria-label={label}
      aria-selected={pressed}
      onPress={onPress}
      style={(state) => [styles.button, style, state.pressed && styles.pressed]}
    >
      <Icon name={icon} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.6 },
});
