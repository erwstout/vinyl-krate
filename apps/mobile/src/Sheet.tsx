import { Chip, color, IconButton, space, Text } from "@vinylkrate/ui";
import type { ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export interface SheetProps {
  title: string;
  children: ReactNode;
  buttons?: ReactNode;
  onClose: () => void;
}

/** Slides up over the lower part of the screen. */
export function Sheet({ title, children, buttons, onClose }: SheetProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable aria-label="Close" onPress={onClose} style={styles.behind} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.header}>
          <Text variant="title" style={styles.title}>
            {title}
          </Text>
          <IconButton icon="close" label="Close" onPress={onClose} style={styles.close} />
        </View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.groups}>
          {children}
        </ScrollView>
        {buttons && <View style={styles.buttons}>{buttons}</View>}
      </View>
    </Modal>
  );
}

/** Choices that belong together. */
export function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text variant="label" tone="muted">
        {name}
      </Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

/** The ways to sort a list, by name. */
export function SortGroup<T extends string>({ sorts, sort, onSort }: { sorts: Record<T, string>; sort: T; onSort: (sort: T) => void }) {
  return (
    <Group name="Sort by">
      {(Object.keys(sorts) as T[]).map((name) => (
        <Chip key={name} label={sorts[name]} selected={sort === name} onPress={() => onSort(name)} />
      ))}
    </Group>
  );
}

const styles = StyleSheet.create({
  behind: { flex: 1, minHeight: 80, backgroundColor: "rgba(13,14,18,.6)" },
  sheet: { flexShrink: 1, maxHeight: "85%", padding: 16, gap: space.l, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: color.card },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 24, lineHeight: 28 },
  close: { backgroundColor: color.surface },
  groups: { gap: space.l },
  group: { gap: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  buttons: { flexDirection: "row", gap: 10 },
});
