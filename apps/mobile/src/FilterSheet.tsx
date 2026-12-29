import type { CollectionRecord } from "@vinylkrate/shared";
import { Button, Chip } from "@vinylkrate/ui";
import { StyleSheet } from "react-native";
import { choices, decadeName, type Filters, filterRecords, noFilters, type Sort, sorts } from "./collection.ts";
import { count } from "./format.ts";
import { Group, Sheet } from "./Sheet.tsx";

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
  const { genres, decades, crates } = choices(records);
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  return (
    <Sheet
      title="Sort and filter"
      onClose={onClose}
      buttons={
        <>
          <Button label="Clear" variant="secondary" onPress={() => onFilters(noFilters)} />
          <Button label={`Show ${count(filterRecords(records, filters).length, "record")}`} onPress={onClose} style={styles.show} />
        </>
      }
    >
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
    </Sheet>
  );
}

const styles = StyleSheet.create({
  show: { flex: 1 },
});
