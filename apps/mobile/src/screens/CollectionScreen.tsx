import type { CollectionRecord } from "@vinylkrate/shared";
import { Button, color, font, Icon, IconButton, radius, space, Text } from "@vinylkrate/ui";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import { BackHandler, FlatList, Pressable, type RefreshControl, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import symbol from "../../assets/symbol-on-dark.png";
import { confirmDelete } from "../confirmDelete.ts";
import { Cover } from "../Cover.tsx";
import { FilterSheet } from "../FilterSheet.tsx";
import { type Filters, filterRecords, letterOf, noFilters, type Sort, sortRecords, sorts } from "../collection.ts";
import { count, known, isRepressing } from "../format.ts";
import { isKept } from "../kept.ts";
import { useOpenRecord } from "../open.ts";
import { useDeleteRecords, useDiscogs, useRecords } from "../queries.ts";
import { Waiting } from "../Screen.tsx";
import { TAB_EDGES, useTabBarSpace } from "../TabBar.tsx";
import { TabTitle } from "../TabHeader.tsx";
import { usePullRefresh } from "../usePullRefresh.tsx";

const layouts = { wall: "Wall view", list: "List view" } as const;
type Layout = keyof typeof layouts;

export function CollectionScreen() {
  const collection = useRecords();
  const { data: records, error, refetch } = collection;
  const refresh = usePullRefresh(refetch);
  const [layout, setLayout] = useState<Layout>("wall");
  const [sort, setSort] = useState<Sort>("newest");
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [choosing, setChoosing] = useState(false);
  const shown = useMemo(() => sortRecords(filterRecords(records ?? [], filters), sort), [records, filters, sort]);
  const remove = useDeleteRecords();
  const { selected, toggle, choose, stop } = useSelection(remove.isPending, remove.reset);
  // Only what is on screen: one that was filtered out or is gone isn't deleted unseen.
  const chosen = useMemo(() => shown.filter(({ id }) => selected?.has(id)), [shown, selected]);
  const filtered = Object.values(filters).flat().length;
  const order = known(sorts[sort], filtered > 0 ? count(filtered, "filter") : null);

  // An empty crate can have been filled since the last time.
  if (!records || (records.length === 0 && isKept(collection))) {
    return (
      <SafeAreaView edges={TAB_EDGES} style={styles.screen}>
        <TabTitle title="Collection" order={order} />
        <Waiting error={error} onRetry={refetch} />
      </SafeAreaView>
    );
  }
  if (records.length === 0) return <EmptyCollection />;
  return (
    <SafeAreaView edges={TAB_EDGES} style={styles.screen}>
      {selected ? (
        <TabTitle
          title={chosen.length > 0 ? `${chosen.length} selected` : "Select records"}
          order="Deleting…"
          action={
            remove.isPending
              ? undefined
              : chosen.length < shown.length
                ? { label: "Select all", onPress: () => choose(shown) }
                : { label: "Select none", onPress: () => choose([]) }
          }
          error={remove.error ?? error}
        >
          <IconButton
            icon="trash"
            label="Delete the selected records"
            disabled={chosen.length === 0 || remove.isPending}
            onPress={() => confirmDelete(chosen, () => remove.mutate(chosen, { onSuccess: stop }), filters.crates)}
          />
          <IconButton icon="close" label="Stop selecting" disabled={remove.isPending} onPress={stop} style={styles.last} />
        </TabTitle>
      ) : (
        <TabTitle title={count(shown.length, "record")} order={order} onOrder={() => setChoosing(true)} error={error}>
          <IconButton icon="select" label="Select records" disabled={shown.length === 0} onPress={() => choose([])} />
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
        </TabTitle>
      )}
      {layout === "wall" ? (
        <Wall records={shown} refresh={refresh} selected={selected} toggle={toggle} />
      ) : (
        <List records={shown} sort={sort} refresh={refresh} selected={selected} toggle={toggle} />
      )}
      {choosing && <FilterSheet records={records} sort={sort} filters={filters} onSort={setSort} onFilters={setFilters} onClose={() => setChoosing(false)} />}
    </SafeAreaView>
  );
}

interface Selection {
  /** By record ID. Null: not selecting, so pressing a record opens it. */
  selected: ReadonlySet<number> | null;
  /** Selects a record, or not any more. Starts selecting if need be. */
  toggle: (id: number) => void;
}

const ignore = () => {};

/** Choosing records to do something with. The phone's back button ends it. Nothing changes while `busy` doing it. */
function useSelection(busy: boolean, onStop: () => void) {
  const [selected, setSelected] = useState<ReadonlySet<number> | null>(null);
  const toggle = useCallback(
    (id: number) => setSelected((now) => (now?.has(id) ? new Set([...now].filter((other) => other !== id)) : new Set(now).add(id))),
    [],
  );
  const choose = (records: CollectionRecord[]) => setSelected(new Set(records.map(({ id }) => id)));
  const stop = useCallback(() => {
    setSelected(null);
    onStop();
  }, [onStop]);
  const selecting = selected !== null;
  useFocusEffect(
    useCallback(() => {
      if (!selecting) return;
      const back = BackHandler.addEventListener("hardwareBackPress", () => {
        if (!busy) stop();
        return true;
      });
      return () => back.remove();
    }, [selecting, busy, stop]),
  );
  return { selected, toggle: busy ? ignore : toggle, choose, stop };
}

/** What a record does when pressed, on the wall and in the list. */
function usePress(record: CollectionRecord, selected: boolean | null, toggle: Selection["toggle"]) {
  const open = useOpenRecord();
  const selecting = selected !== null;
  return {
    role: selecting ? "checkbox" : "link",
    "aria-checked": selected ?? undefined,
    onPress: () => (selecting ? toggle(record.id) : open(record.id)),
    onLongPress: () => toggle(record.id),
  } as const;
}

interface RecordProps {
  record: CollectionRecord;
  /** Null: not selecting. */
  selected: boolean | null;
  toggle: Selection["toggle"];
}

/** Over a cover while selecting. */
function Mark({ selected }: { selected: boolean | null }) {
  if (selected === null) return null;
  return (
    <View pointerEvents="none" style={[styles.mark, selected && styles.markOn]}>
      <View style={[styles.tick, selected && styles.tickOn]}>{selected && <Icon name="check" size={16} strokeWidth={3} color={color.onAccent} />}</View>
    </View>
  );
}

const GAP = 2;

type Refresh = React.ReactElement<React.ComponentProps<typeof RefreshControl>>;

/** Covers edge to edge, three in a row. The first one is shown large, with two beside it. */
function Wall({ records, refresh, selected, toggle }: Selection & { records: CollectionRecord[]; refresh: Refresh }) {
  const { width } = useWindowDimensions();
  const tabBar = useTabBarSpace();
  const tile = (width - 2 * GAP) / 3;
  const large = 2 * tile + GAP;
  const isSelected = ({ id }: CollectionRecord) => selected?.has(id) ?? null;
  const rows = useMemo(() => Array.from({ length: Math.ceil(records.length / 3) }, (_, row) => records.slice(row * 3, row * 3 + 3)), [records]);
  return (
    <FlatList
      showsVerticalScrollIndicator={false}
      data={rows}
      extraData={selected}
      contentContainerStyle={{ paddingBottom: tabBar }}
      keyExtractor={(row) => String(row[0]?.id)}
      refreshControl={refresh}
      getItemLayout={(_, index) => ({ index, length: (index === 0 ? large : tile) + GAP, offset: index === 0 ? 0 : large + GAP + (index - 1) * (tile + GAP) })}
      renderItem={({ item: [first, ...others], index }) => {
        if (!first) return null;
        const side = others.map((record) => <Tile key={record.id} record={record} size={tile} selected={isSelected(record)} toggle={toggle} />);
        return (
          <View style={styles.wallRow}>
            <Tile record={first} size={index === 0 ? large : tile} selected={isSelected(first)} toggle={toggle} />
            {index === 0 ? <View style={styles.wallSide}>{side}</View> : side}
          </View>
        );
      }}
    />
  );
}

/** Kept as it is while others are selected: there can be hundreds on screen and around it. */
const Tile = memo(function Tile({ record, size, selected, toggle }: RecordProps & { size: number }) {
  const press = usePress(record, selected, toggle);
  return (
    <Pressable {...press} aria-label={`${record.title} by ${record.artist}`}>
      <Cover source={record.thumb} title={record.title} artist={record.artist} size={size} />
      <Mark selected={selected} />
    </Pressable>
  );
});

const ROW_HEIGHT = 78;

function List({ records, sort, refresh, selected, toggle }: Selection & { records: CollectionRecord[]; sort: Sort; refresh: Refresh }) {
  const tabBar = useTabBarSpace();
  const list = useRef<FlatList<CollectionRecord>>(null);
  const letters = sort === "artist" || sort === "title" ? records.map((record) => letterOf(record, sort)) : null;
  const jumps = letters ? [...new Set(letters)] : [];
  return (
    <View style={styles.screen}>
      <FlatList
        showsVerticalScrollIndicator={false}
        ref={list}
        data={records}
        extraData={selected}
        contentContainerStyle={{ paddingBottom: tabBar }}
        keyExtractor={(record) => String(record.id)}
        refreshControl={refresh}
        getItemLayout={(_, index) => ({ index, length: ROW_HEIGHT, offset: ROW_HEIGHT * index })}
        renderItem={({ item: record, index }) => {
          const letter = letters?.[index];
          // Empty for those after the first of a letter.
          return (
            <Row record={record} letter={letter === letters?.[index - 1] && letter ? "" : letter} selected={selected?.has(record.id) ?? null} toggle={toggle} />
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

/** `letter`: what it is filed under, or undefined in a list without letters. */
const Row = memo(function Row({ record, letter, selected, toggle }: RecordProps & { letter: string | undefined }) {
  const press = usePress(record, selected, toggle);
  return (
    <Pressable {...press} style={[styles.listRow, letter !== undefined && styles.listRowWithLetters, selected && styles.listRowOn]}>
      {letter !== undefined && <Text style={styles.letter}>{letter}</Text>}
      <View>
        <Cover source={record.thumb} title={record.title} artist={record.artist} size={64} />
        <Mark selected={selected} />
      </View>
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
        {isRepressing(record) && (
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
});

function EmptyCollection() {
  const router = useRouter();
  const { data: discogs } = useDiscogs();
  const tabBar = useTabBarSpace();
  return (
    <SafeAreaView edges={TAB_EDGES} style={styles.screen}>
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
  last: { marginRight: -10 },
  mark: { ...StyleSheet.absoluteFill, alignItems: "flex-end", padding: 6 },
  markOn: { borderWidth: 3, padding: 3, borderColor: color.accent, backgroundColor: "rgba(13,14,18,.45)" },
  tick: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: color.text,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(13,14,18,.5)",
  },
  tickOn: { borderColor: color.accent, backgroundColor: color.accent },
  layouts: { flexDirection: "row", borderRadius: 22, backgroundColor: color.card },
  layoutOn: { backgroundColor: color.paper },
  footer: { padding: 16, paddingTop: space.m, gap: 10 },
  wallRow: { flexDirection: "row", gap: GAP, marginBottom: GAP },
  wallSide: { gap: GAP },
  listRow: { flexDirection: "row", alignItems: "center", gap: 14, height: ROW_HEIGHT, paddingHorizontal: 16 },
  listRowOn: { backgroundColor: color.card },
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
