import type { CollectionRecord } from "@vinylkrate/shared";
import { Button, color, font, Icon, IconButton, radius, space, Text } from "@vinylkrate/ui";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import symbol from "../../assets/symbol-on-dark.png";
import wordmark from "../../assets/wordmark-on-dark.png";
import { Cover } from "../Cover.tsx";
import { FilterSheet } from "../FilterSheet.tsx";
import { type Filters, filterRecords, letterOf, noFilters, type Sort, sortRecords, sorts } from "../collection.ts";
import { count, known, withOriginal } from "../format.ts";
import { useDiscogs, useRecords } from "../queries.ts";
import { Waiting } from "../Screen.tsx";
import { TAB_EDGES, useTabBarSpace } from "../TabBar.tsx";

const layouts = { wall: "Wall view", list: "List view" } as const;
type Layout = keyof typeof layouts;

export function CollectionScreen() {
  const router = useRouter();
  const { data: records, error, refetch } = useRecords();
  const [refreshing, setRefreshing] = useState(false);
  const [layout, setLayout] = useState<Layout>("wall");
  const [sort, setSort] = useState<Sort>("newest");
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [choosing, setChoosing] = useState(false);
  const shown = useMemo(() => sortRecords(filterRecords(records ?? [], filters), sort), [records, filters, sort]);
  const filtered = Object.values(filters).flat().length;

  // Settings stay in reach: the address may have changed.
  if (!records) {
    return (
      <SafeAreaView edges={TAB_EDGES} style={styles.screen}>
        <View style={styles.header}>
          <TopBar />
        </View>
        <Waiting error={error} onRetry={refetch} />
      </SafeAreaView>
    );
  }
  if (records.length === 0) return <EmptyCollection />;
  const pull = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };
  const refresh = <RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={color.accent} colors={[color.accent]} />;
  return (
    <SafeAreaView edges={TAB_EDGES} style={styles.screen}>
      <View style={styles.header}>
        <TopBar onSearch={() => router.push({ pathname: "/search", params: { from: "collection" } })} />
        <View style={styles.titleRow}>
          <View style={styles.title}>
            <Text variant="title" style={styles.count}>
              {count(shown.length, "record")}
            </Text>
            <Pressable role="button" aria-label="Sort and filter" onPress={() => setChoosing(true)} hitSlop={10} style={styles.sort}>
              <Text variant="small" tone="muted">
                {known(sorts[sort], filtered > 0 ? count(filtered, "filter") : null)}
              </Text>
              <Icon name="down" size={15} color={color.textMuted} />
            </Pressable>
          </View>
          <View style={styles.layouts}>
            {(["wall", "list"] as const).map((name) => (
              <IconButton
                key={name}
                icon={name}
                label={layouts[name]}
                pressed={layout === name}
                color={layout === name ? color.onPaper : color.textMuted}
                style={layout === name && styles.layoutOn}
                onPress={() => setLayout(name)}
              />
            ))}
          </View>
        </View>
        {/* The records stay on screen when loading them again fails. */}
        {error && (
          <Text variant="small" tone="danger" role="alert">
            {error.message}
          </Text>
        )}
      </View>
      {layout === "wall" ? <Wall records={shown} refresh={refresh} /> : <List records={shown} sort={sort} refresh={refresh} />}
      {choosing && <FilterSheet records={records} sort={sort} filters={filters} onSort={setSort} onFilters={setFilters} onClose={() => setChoosing(false)} />}
    </SafeAreaView>
  );
}

function TopBar({ onSearch }: { onSearch?: () => void }) {
  const router = useRouter();
  return (
    <View style={styles.topBar}>
      <Image source={wordmark} style={styles.wordmark} contentFit="contain" alt="VinylKrate" />
      <View style={styles.topButtons}>
        {onSearch && <IconButton icon="search" label="Search" onPress={onSearch} />}
        <IconButton icon="settings" label="Settings" onPress={() => router.push("/settings")} />
      </View>
    </View>
  );
}

const GAP = 2;

type Refresh = React.ReactElement<React.ComponentProps<typeof RefreshControl>>;

/** Covers edge to edge, three in a row. The first one is shown large, with two beside it. */
function Wall({ records, refresh }: { records: CollectionRecord[]; refresh: Refresh }) {
  const { width } = useWindowDimensions();
  const tabBar = useTabBarSpace();
  const tile = (width - 2 * GAP) / 3;
  const large = 2 * tile + GAP;
  const rows = useMemo(() => Array.from({ length: Math.ceil(records.length / 3) }, (_, row) => records.slice(row * 3, row * 3 + 3)), [records]);
  return (
    <FlatList
      data={rows}
      contentContainerStyle={{ paddingBottom: tabBar }}
      keyExtractor={(row) => String(row[0]?.id)}
      refreshControl={refresh}
      getItemLayout={(_, index) => ({ index, length: (index === 0 ? large : tile) + GAP, offset: index === 0 ? 0 : large + GAP + (index - 1) * (tile + GAP) })}
      renderItem={({ item: [first, ...others], index }) => {
        if (!first) return null;
        const side = others.map((record) => <Tile key={record.id} record={record} size={tile} />);
        return (
          <View style={styles.wallRow}>
            <Tile record={first} size={index === 0 ? large : tile} />
            {index === 0 ? <View style={styles.wallSide}>{side}</View> : side}
          </View>
        );
      }}
    />
  );
}

const useOpenRecord = () => {
  const router = useRouter();
  return (id: number) => router.push({ pathname: "/record/[id]", params: { id: String(id) } });
};

function Tile({ record, size }: { record: CollectionRecord; size: number }) {
  const open = useOpenRecord();
  return (
    <Pressable role="link" aria-label={`${record.title} by ${record.artist}`} onPress={() => open(record.id)}>
      <Cover source={record.thumb} title={record.title} artist={record.artist} size={size} />
    </Pressable>
  );
}

const ROW_HEIGHT = 78;

function List({ records, sort, refresh }: { records: CollectionRecord[]; sort: Sort; refresh: Refresh }) {
  const open = useOpenRecord();
  const tabBar = useTabBarSpace();
  const list = useRef<FlatList<CollectionRecord>>(null);
  const letters = sort === "artist" || sort === "title" ? records.map((record) => letterOf(record, sort)) : null;
  const jumps = letters ? [...new Set(letters)] : [];
  return (
    <View style={styles.screen}>
      <FlatList
        ref={list}
        data={records}
        contentContainerStyle={{ paddingBottom: tabBar }}
        keyExtractor={(record) => String(record.id)}
        refreshControl={refresh}
        getItemLayout={(_, index) => ({ index, length: ROW_HEIGHT, offset: ROW_HEIGHT * index })}
        renderItem={({ item: record, index }) => {
          const letter = letters?.[index];
          return (
            <Pressable role="link" onPress={() => open(record.id)} style={[styles.listRow, letters && styles.listRowWithLetters]}>
              {letters && <Text style={styles.letter}>{letter === letters[index - 1] ? "" : letter}</Text>}
              <Cover source={record.thumb} title={record.title} artist={record.artist} size={64} />
              <View style={styles.listText}>
                <Text variant="label" numberOfLines={1}>
                  {record.title}
                </Text>
                <Text variant="small" tone="muted" numberOfLines={1}>
                  {record.artist}
                </Text>
              </View>
              <View style={styles.listFacts}>
                <Text variant="label">{record.year ?? ""}</Text>
                {withOriginal("", record) !== "" && (
                  <Text variant="small" tone="muted">
                    orig. {record.originalYear}
                  </Text>
                )}
                <Text variant="small" tone="muted">
                  {[...new Set(record.copies.flatMap(({ recordCondition }) => recordCondition ?? []))].join(", ")}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />
      {letters && (
        <View style={[styles.jumps, { bottom: tabBar }]}>
          {jumps.map((letter) => (
            <Pressable
              key={letter}
              role="button"
              aria-label={`Go to ${letter}`}
              onPress={() => list.current?.scrollToIndex({ index: letters.indexOf(letter), animated: false })}
              style={styles.jump}
            >
              <Text style={styles.jumpLetter}>{letter}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function EmptyCollection() {
  const router = useRouter();
  const { data: discogs } = useDiscogs();
  const tabBar = useTabBarSpace();
  return (
    <SafeAreaView edges={TAB_EDGES} style={styles.screen}>
      <View style={styles.header}>
        <TopBar />
      </View>
      <View style={styles.empty}>
        <Image source={symbol} style={styles.symbol} contentFit="contain" alt="" />
        <Text variant="title" style={styles.centered}>
          The crate’s empty
        </Text>
        <Text tone="muted" style={styles.centered}>
          Search for a record, scan its barcode, or bring in the collection you keep on Discogs.
        </Text>
      </View>
      <View style={[styles.footer, { paddingBottom: tabBar }]}>
        <Button label="Search for a record" icon="search" onPress={() => router.push("/search")} />
        <Button label="Scan a barcode" icon="barcode" onPress={() => router.push("/add")} />
        {discogs?.username === null ? (
          <Button label="Add your Discogs token first" variant="secondary" onPress={() => router.push("/discogs")} />
        ) : (
          <Button label="Import from Discogs" variant="secondary" onPress={() => router.push("/import")} />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: space.m, gap: space.m },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  topButtons: { flexDirection: "row", marginRight: -10 },
  wordmark: { width: 162, height: 15 },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { flex: 1 },
  count: { fontSize: 30, lineHeight: 34 },
  sort: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 30, alignSelf: "flex-start" },
  layouts: { flexDirection: "row", borderRadius: 22, backgroundColor: color.card },
  layoutOn: { backgroundColor: color.paper },
  footer: { padding: 16, paddingTop: space.m, gap: 10 },
  wallRow: { flexDirection: "row", gap: GAP, marginBottom: GAP },
  wallSide: { gap: GAP },
  listRow: { flexDirection: "row", alignItems: "center", gap: 14, height: ROW_HEIGHT, paddingHorizontal: 16 },
  listRowWithLetters: { paddingRight: 34 },
  letter: { width: 20, color: color.accent, fontFamily: font.display, fontWeight: "800", fontSize: 22, lineHeight: 28 },
  listText: { flex: 1 },
  listFacts: { alignItems: "flex-end" },
  jumps: { position: "absolute", right: 0, top: 0, width: 32, paddingVertical: space.xs },
  jump: { flex: 1, maxHeight: 24, alignItems: "center", justifyContent: "center" },
  jumpLetter: { fontFamily: font.body, fontWeight: "600", fontSize: 11, lineHeight: 14, color: color.textMuted },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.m, padding: space.l },
  symbol: { width: 200, height: 200, borderRadius: radius.card },
  centered: { textAlign: "center" },
});
