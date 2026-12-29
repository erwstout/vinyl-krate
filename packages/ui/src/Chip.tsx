import { Pressable, StyleSheet } from "react-native";
import { Text } from "./Text.tsx";
import { color } from "./tokens.ts";

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress: () => void;
  /** For a screen reader, when the label alone doesn't say what it is about. */
  "aria-label"?: string;
}

/** One of several choices. */
export function Chip({ label, selected = false, onPress, "aria-label": ariaLabel }: ChipProps) {
  return (
    <Pressable role="button" aria-label={ariaLabel} aria-selected={selected} onPress={onPress} style={[styles.chip, selected && styles.selected]}>
      <Text variant="label" style={selected && styles.selectedLabel}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16, borderRadius: 22, backgroundColor: color.surface },
  selected: { backgroundColor: color.paper },
  selectedLabel: { color: color.onPaper },
});
