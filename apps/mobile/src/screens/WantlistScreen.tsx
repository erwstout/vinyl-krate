import type { Want } from "@vinylkrate/shared";
import { Button, Chip, color, IconButton, space, Text } from "@vinylkrate/ui";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, SectionList, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useChecking } from "../Checking.tsx";
import { Cover } from "../Cover.tsx";
import { choosePressing } from "../choosePressing.ts";
import { isKept } from "../kept.ts";
import { useWants } from "../queries.ts";
import { Waiting } from "../Screen.tsx";
import { Group, Sheet } from "../Sheet.tsx";
import { TAB_EDGES, useTabBarSpace } from "../TabBar.tsx";
import { TabTitle } from "../TabHeader.tsx";
import { usePullRefresh } from "../usePullRefresh.tsx";
import { lookingFor, shelve, toAlbum, type WantSort, wantSorts } from "../wantlist.ts";

const isWantSort = (name: string): name is WantSort => name in wantSorts;

export function WantlistScreen() {
  const router = useRouter();
  const list = useWants();
  const { data: wants, error, refetch } = list;
  const refresh = usePullRefresh(refetch);
  const [sort, setSort] = useState<WantSort>("store");
  const [choosing, setChoosing] = useState(false);
  const tabBar = useTabBarSpace();
  const shelves = useMemo(() => shelve(wants ?? [], sort), [wants, sort]);
  const add = () => router.push("/search");

  return (
    <SafeAreaView edges={TAB_EDGES} style={styles.screen}>
      <TabTitle
        title={wants?.length ? `${wants.length} to find` : "Wantlist"}
        order={wantSorts[sort]}
        onOrder={wants && wants.length > 1 ? () => setChoosing(true) : undefined}
        error={wants && error}
      >
        <IconButton icon="plus" label="Add to wantlist" onPress={add} style={styles.add} />
      </TabTitle>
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
          showsVerticalScrollIndicator={false}
          sections={shelves}
          keyExtractor={(want) => String(want.id)}
          stickySectionHeadersEnabled={false}
          refreshControl={refresh}
          contentContainerStyle={[styles.list, { paddingBottom: tabBar }]}
          renderSectionHeader={({ section: { genre } }) =>
            genre === null ? null : (
              <Text variant="heading" style={styles.genre}>
                {genre}
              </Text>
            )
          }
          extraData={isKept(list)}
          // Someone can have picked another pressing since the last time the app was open.
          renderItem={({ item }) => <Row want={item} current={!isKept(list)} />}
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

function Row({ want, current }: { want: Want; current: boolean }) {
  const router = useRouter();
  const { setChecked, setChosen } = useChecking();
  const { id, title, artist, thumb, anyPressing } = want;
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
        accessibilityHint="Changes what you’re looking for"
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
          <View style={styles.facts}>
            {lookingFor(want).map((line) => (
              <Text key={line} variant="small" tone="muted" numberOfLines={2}>
                {line}
              </Text>
            ))}
          </View>
        </View>
      </Pressable>
      <Pressable
        role="button"
        aria-label={`Got it: ${title}`}
        onPress={gotIt}
        disabled={!current}
        style={({ pressed }) => [styles.gotIt, (pressed || !current) && styles.pressed]}
      >
        <Text variant="small" style={styles.gotItLabel}>
          Got it
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  add: { marginRight: -10 },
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
