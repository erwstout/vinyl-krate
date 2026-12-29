import type { ArtistPhoto as Photo } from "@vinylkrate/shared";
import { Button, color, IconButton, space, Text } from "@vinylkrate/ui";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ArtistPhoto, Fade } from "../ArtistPhoto.tsx";
import { type Artist, listArtists } from "../artists.ts";
import { useOpenArtist } from "../openArtist.ts";
import { count } from "../format.ts";
import { useArtistPhotos, useRecords } from "../queries.ts";
import { Waiting } from "../Screen.tsx";
import { TAB_EDGES, useTabBarSpace } from "../TabBar.tsx";

const GAP = 2;
const LARGE = 300;
const SMALL = 236;

/** Everyone in the collection, edge to edge. Whoever has the most records is shown large. */
export function ArtistsScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { data: records, error, refetch } = useRecords();
  const photos = useArtistPhotos();
  const [refreshing, setRefreshing] = useState(false);
  const tabBar = useTabBarSpace();
  const artists = useMemo(() => listArtists(records ?? []), [records]);
  const rows = useMemo(() => inRows(artists), [artists]);
  const pull = () => {
    setRefreshing(true);
    void Promise.all([refetch(), photos.refetch()]).finally(() => setRefreshing(false));
  };
  const problem = error ?? photos.error;

  return (
    <SafeAreaView edges={TAB_EDGES} style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text variant="title" style={styles.title}>
            {artists.length > 0 ? count(artists.length, "artist") : "Artists"}
          </Text>
          {artists.length > 0 && (
            <IconButton
              icon="search"
              label="Search"
              onPress={() => router.push({ pathname: "/search", params: { from: "collection" } })}
              style={styles.search}
            />
          )}
        </View>
        {/* The artists stay on screen when loading them again fails, and without photos there are covers. */}
        {records && problem && (
          <Text variant="small" tone="danger" role="alert">
            {problem.message}
          </Text>
        )}
      </View>
      {!records && <Waiting error={error} onRetry={refetch} />}
      {records && artists.length === 0 && (
        <View style={[styles.empty, { paddingBottom: tabBar }]}>
          <Text variant="title" style={styles.centered}>
            Nobody here yet
          </Text>
          <Text tone="muted" style={styles.centered}>
            Whoever made the records in your collection shows up here.
          </Text>
          <Button label="Search for a record" icon="search" onPress={() => router.push("/search")} style={styles.add} />
        </View>
      )}
      {artists.length > 0 && (
        <FlatList
          data={rows}
          keyExtractor={([first]) => first!.key}
          contentContainerStyle={{ paddingBottom: tabBar }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={color.accent} colors={[color.accent]} />}
          getItemLayout={(_, index) => ({
            index,
            length: (index === 0 ? LARGE : SMALL) + GAP,
            offset: index === 0 ? 0 : LARGE + GAP + (index - 1) * (SMALL + GAP),
          })}
          renderItem={({ item: row, index }) => (
            <View style={styles.row}>
              {row.map((artist) => (
                <Tile
                  key={artist.key}
                  artist={artist}
                  photo={photos.data?.get(artist.key) ?? null}
                  large={index === 0}
                  width={index === 0 ? width : (width - GAP) / 2}
                />
              ))}
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

/** The first one alone, then two in a row. */
function inRows(artists: Artist[]): Artist[][] {
  const rows = artists.slice(0, 1).map((artist) => [artist]);
  for (let i = 1; i < artists.length; i += 2) rows.push(artists.slice(i, i + 2));
  return rows;
}

function Tile({ artist, photo, large, width }: { artist: Artist; photo: Photo | null; large: boolean; width: number }) {
  const openArtist = useOpenArtist();
  const { name, records } = artist;
  const height = large ? LARGE : SMALL;
  const owned = count(records.length, "record");
  return (
    <Pressable role="link" aria-label={`${name}, ${owned}`} onPress={() => openArtist(name)}>
      <ArtistPhoto name={name} photo={photo} records={records} width={width} height={height} large={large} />
      <Fade height={large ? 150 : 130} to="#000000" opacity={0.82} />
      <View style={styles.caption}>
        <Text variant="heading" numberOfLines={large ? 2 : 3} style={[styles.name, large && styles.nameLarge]}>
          {name}
        </Text>
        <Text variant="small">{owned}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: space.m },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  title: { fontSize: 30, lineHeight: 34 },
  search: { marginRight: -10 },
  row: { flexDirection: "row", gap: GAP, marginBottom: GAP },
  caption: { position: "absolute", left: 12, right: 12, bottom: 11 },
  name: { fontSize: 20, lineHeight: 22, letterSpacing: -0.3 },
  nameLarge: { fontSize: 34, lineHeight: 36 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.m, padding: space.l },
  centered: { textAlign: "center" },
  add: { alignSelf: "stretch", marginTop: space.s },
});
