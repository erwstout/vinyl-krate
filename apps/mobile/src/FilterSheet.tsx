import type { CollectionRecord } from "@vinylkrate/shared";
import { Button, Chip, color, IconButton, space, Text } from "@vinylkrate/ui";
import type { ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { choices, decadeName, type Filters, filterRecords, noFilters, type Sort, sorts } from "./collection.ts";
import { count } from "./format.ts";

interface FilterSheetProps {
  records: CollectionRecord[];
  sort: Sort;
  filters: Filters;
  onSort: (sort: Sort) => void;
  onFilters: (filters: Filters) => void;
  onClose: () => void;
}

const isSort = (name: string): name is Sort => name in sorts;

export function FilterSheet({ records, sort, filters, onSort, onFilters, onClose }: FilterSheetProps) {
  const insets = useSafeAreaInsets();
  const { genres, decades, crates } = choices(records);
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable aria-label="Close" onPress={onClose} style={styles.behind} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.header}>
          <Text variant="title" style={styles.title}>
            Sort and filter
          </Text>
          <IconButton icon="close" label="Close" onPress={onClose} style={styles.close} />
        </View>
        <ScrollView contentContainerStyle={styles.groups}>
          <Group name="Sort by">
            {Object.keys(sorts)
              .filter(isSort)
              .map((name) => (
                <Chip key={name} label={sorts[name]} selected={sort === name} onPress={() => onSort(name)} />
              ))}
          </Group>
          {genres.length > 0 && (
            <Group name="Genre">
              {genres.map((genre) => (
                <Chip
                  key={genre}
                  label={genre}
                  selected={filters.genres.includes(genre)}
                  onPress={() => onFilters({ ...filters, genres: toggle(filters.genres, genre) })}
                />
              ))}
            </Group>
          )}
          {decades.length > 0 && (
            <Group name="Decade">
              {decades.map((decade) => (
                <Chip
                  key={decade}
                  label={decadeName(decade)}
                  selected={filters.decades.includes(decade)}
                  onPress={() => onFilters({ ...filters, decades: toggle(filters.decades, decade) })}
                />
              ))}
            </Group>
          )}
          {crates.length > 0 && (
            <Group name="Crate">
              {crates.map((crate) => (
                <Chip
                  key={crate}
                  label={crate}
                  selected={filters.crates.includes(crate)}
                  onPress={() => onFilters({ ...filters, crates: toggle(filters.crates, crate) })}
                />
              ))}
            </Group>
          )}
        </ScrollView>
        <View style={styles.buttons}>
          <Button label="Clear" variant="secondary" onPress={() => onFilters(noFilters)} />
          <Button label={`Show ${count(filterRecords(records, filters).length, "record")}`} onPress={onClose} style={styles.show} />
        </View>
      </View>
    </Modal>
  );
}

function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text variant="label" tone="muted">
        {name}
      </Text>
      <View style={styles.chips}>{children}</View>
    </View>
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
  show: { flex: 1 },
});
