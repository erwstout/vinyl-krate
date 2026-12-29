import type { Want } from "@vinylkrate/shared";
import { Button, Chip, color, Icon, IconButton, space, Text } from "@vinylkrate/ui";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, SectionList, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useChecking } from "../Checking.tsx";
import { Cover } from "../Cover.tsx";
import { choosePressing } from "../choosePressing.ts";
import { useWants } from "../queries.ts";
import { Waiting } from "../Screen.tsx";
import { Group, Sheet } from "../Sheet.tsx";
import { TAB_EDGES, useTabBarSpace } from "../TabBar.tsx";
import { lookingFor, shelve, toAlbum, type WantSort, wantSorts } from "../wantlist.ts";

const isWantSort = (name: string): name is WantSort => name in wantSorts;

export function WantlistScreen() {
  const router = useRouter();
  const { data: wants, error, refetch } = useWants();
  const [refreshing, setRefreshing] = useState(false);
  const [sort, setSort] = useState<WantSort>("store");
  const [choosing, setChoosing] = useState(false);
  const tabBar = useTabBarSpace();
  const shelves = useMemo(() => shelve(wants ?? [], sort), [wants, sort]);
  const pull = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };
  const add = () => router.push("/search");

  return (
    <SafeAreaView edges={TAB_EDGES} style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text variant="title" style={styles.title}>
            {wants?.length ? `${wants.length} to find` : "Wantlist"}
          </Text>
          <IconButton icon="plus" label="Add to wantlist" onPress={add} style={styles.add} />
        </View>
        {wants && wants.length > 1 && (
          <Pressable role="button" aria-label={`Sorted by: ${wantSorts[sort]}`} onPress={() => setChoosing(true)} hitSlop={6} style={styles.sort}>
            <Text variant="small" tone="muted">
              {wantSorts[sort]}
            </Text>
            <Icon name="down" size={15} color={color.textMuted} />
          </Pressable>
        )}
        {/* The list stays on screen when loading it again fails. */}
        {wants && error && (
          <Text variant="small" tone="danger" role="alert">
            {error.message}
          </Text>
        )}
      </View>
      {!wants && <Waiting error={error} onRetry={refetch} />}
      {wants?.length === 0 && (
        <View style={[styles.empty, { paddingBottom: tabBar }]}>
          <Text variant="title" style={styles.centered}>
            Nothing to find
          </Text>
          <Text tone="muted" style={styles.centered}>
            Search for a record you’re after and press “Want it”. It leaves this list once you add it to your collection.
          </Text>
          <Button label="Search for a record" icon="search" onPress={add} style={styles.search} />
        </View>
      )}
      {wants && wants.length > 0 && (
        <SectionList
          sections={shelves}
          keyExtractor={(want) => String(want.id)}
          stickySectionHeadersEnabled={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={color.accent} colors={[color.accent]} />}
          contentContainerStyle={[styles.list, { paddingBottom: tabBar }]}
          renderSectionHeader={({ section: { genre } }) =>
            genre === null ? null : (
              <Text variant="heading" style={styles.genre}>
                {genre}
              </Text>
            )
          }
          renderItem={({ item }) => <Row want={item} />}
        />
      )}
      {choosing && (
        <Sheet title="Sort" onClose={() => setChoosing(false)}>
          <Group name="Sort by">
            {Object.keys(wantSorts)
              .filter(isWantSort)
              .map((name) => (
                <Chip
                  key={name}
                  label={wantSorts[name]}
                  selected={sort === name}
                  onPress={() => {
                    setSort(name);
                    setChoosing(false);
                  }}
                />
              ))}
          </Group>
        </Sheet>
      )}
    </SafeAreaView>
  );
}

function Row({ want }: { want: Want }) {
  const router = useRouter();
  const { setChecked, setChosen } = useChecking();
  const { id, title, artist, thumb, notes, anyPressing } = want;
  const facts = lookingFor(want);
  const gotIt = () => {
    if (anyPressing) {
      setChecked({ album: toAlbum(want), scanned: false });
      router.push("/pressing");
    } else {
      setChosen(choosePressing(want));
      router.push("/copy");
    }
  };
  return (
    <View style={styles.row}>
      <Pressable
        role="link"
        aria-label={`${title} by ${artist}, change what you’re looking for`}
        onPress={() => router.push({ pathname: "/want/[id]", params: { id: String(id) } })}
        style={styles.want}
      >
        <Cover source={thumb} title={title} artist={artist} size={108} />
        <View style={styles.text}>
          <Text variant="heading" style={styles.rowTitle} numberOfLines={2}>
            {title}
          </Text>
          <Text variant="label" numberOfLines={1}>
            {artist}
          </Text>
          {facts !== "" && (
            <Text variant="small" tone="muted" numberOfLines={2} style={styles.facts}>
              {facts}
            </Text>
          )}
          {notes && (
            <Text variant="small" tone="muted" numberOfLines={1}>
              {notes}
            </Text>
          )}
        </View>
      </Pressable>
      <Pressable role="button" aria-label={`Got it: ${title}`} onPress={gotIt} style={({ pressed }) => [styles.gotIt, pressed && styles.pressed]}>
        <Text variant="small" style={styles.gotItLabel}>
          Got it
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: space.s },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  title: { fontSize: 30, lineHeight: 34 },
  add: { marginRight: -10 },
  sort: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 36, alignSelf: "flex-start" },
  list: { paddingHorizontal: 16 },
  genre: { fontSize: 22, lineHeight: 27, paddingTop: 14, paddingBottom: space.m },
  row: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 10 },
  want: { flex: 1, flexDirection: "row", alignItems: "center", gap: 14 },
  text: { flex: 1 },
  rowTitle: { fontSize: 19, lineHeight: 22 },
  facts: { marginTop: space.xs },
  gotIt: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 22, backgroundColor: color.surface },
  gotItLabel: { fontWeight: "600" },
  pressed: { opacity: 0.7 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.m, padding: space.l },
  centered: { textAlign: "center" },
  search: { alignSelf: "stretch", marginTop: space.s },
});
