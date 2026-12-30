import { type Album, type CollectionRecord, findOwned, lookupSourceNames, searchRecords } from "@vinylkrate/shared";
import { Button, color, font, Icon, IconButton, space, Text } from "@vinylkrate/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { useChecking } from "../Checking.tsx";
import { ArtistPhoto, Fade } from "../ArtistPhoto.tsx";
import { type Artist, findArtist, listArtists } from "../artists.ts";
import { useOpenArtist, useOpenRecord } from "../open.ts";
import { byAlbum } from "../collection.ts";
import { Cover } from "../Cover.tsx";
import { count, known, labelAndNumber, listed, withOriginal } from "../format.ts";
import type { Checked } from "../ownership.ts";
import { type LookupQuery, useArtistPhotos, useLookup, useCurrentRecords } from "../queries.ts";
import { Screen, Section, Waiting } from "../Screen.tsx";

/** How long typing has to stop before asking Discogs, which allows one search a second. */
const TYPING_PAUSE_MS = 700;
const MIN_LENGTH = 2;
const ARTIST_HEIGHT = 148;
/** How many albums of a search in the collection to show. One letter can match thousands, and all of them are drawn. */
const MAX_SHOWN = 50;
const NO_RECORDS: CollectionRecord[] = [];

/**
 * Searches the collection while typing, and Discogs after. Also lists what a
 * scanned barcode found when that is more than one album.
 */
export function SearchScreen() {
  const { barcode, from } = useLocalSearchParams<{ barcode?: string; from?: "collection" }>();
  const router = useRouter();
  const openRecord = useOpenRecord();
  const { setChecked } = useChecking();
  const collection = useCurrentRecords();
  const records = collection.data ?? NO_RECORDS;
  const artists = useMemo(() => listArtists(records), [records]);
  const [text, setText] = useState("");
  const [query, setQuery] = useState<LookupQuery | null>(barcode ? { barcode } : null);
  const typed = text.trim();
  const own = useMemo(() => byAlbum(searchRecords(records, typed)), [records, typed]);

  useEffect(() => {
    // Back to what the scan found, if that is where this started.
    if (!typed) return setQuery(barcode ? { barcode } : null);
    const timer = setTimeout(() => setQuery(typed.length >= MIN_LENGTH ? { q: typed } : null), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed, barcode]);

  // Only when looking around: someone in a store wants to know about the record.
  const artist = from === "collection" ? findArtist(artists, typed) : undefined;
  const lookup = useLookup(query);
  const albums = lookup.data?.albums ?? [];
  /** The answer is for what is typed now. */
  const settled = query !== null && ("barcode" in query ? !typed : query.q === typed);

  const show = (checked: Checked) => {
    setChecked(checked);
    router.push("/result");
  };
  const openOwn = (found: CollectionRecord[]) => (from === "collection" && found[0] ? openRecord(found[0].id) : show({ recordIds: found.map(({ id }) => id) }));

  return (
    <Screen
      header={
        <View style={styles.header}>
          <IconButton icon="back" label="Back" onPress={() => router.back()} style={styles.back} />
          <View style={styles.field}>
            <Icon name="search" size={20} color={color.onPaper} strokeWidth={2.2} />
            <TextInput
              aria-label="Artist, title or catalog number"
              placeholder={barcode ? `Barcode ${barcode}` : "Artist, title or catalog number"}
              placeholderTextColor={color.onPaperMuted}
              selectionColor={color.accent}
              value={text}
              onChangeText={setText}
              onSubmitEditing={() => typed.length >= MIN_LENGTH && setQuery({ q: typed })}
              autoFocus={!barcode}
              autoCorrect={false}
              enterKeyHint="search"
              style={styles.input}
            />
            {text !== "" && <IconButton icon="close" label="Clear" color={color.onPaper} onPress={() => setText("")} />}
          </View>
        </View>
      }
      footer={
        <View style={styles.footer}>
          <Button label="Scan instead" icon="barcode" variant="secondary" onPress={() => router.dismissTo("/add")} style={styles.half} />
          <Button label="Add by hand" icon="plus" variant="secondary" onPress={() => router.push("/by-hand")} style={styles.half} />
        </View>
      }
    >
      {/* Without the collection there is no telling what is yours. */}
      {!collection.data && <Waiting error={collection.error} onRetry={collection.refetch} />}
      {artist && <ArtistCard artist={artist} />}
      {collection.data && typed !== "" && (
        <Section title="In your collection">
          {own.length === 0 && <Text tone="muted">Nothing that matches.</Text>}
          {own.slice(0, MAX_SHOWN).map((found) => (
            <OwnAlbum key={found[0]?.id} records={found} onPress={() => openOwn(found)} />
          ))}
          {own.length > MAX_SHOWN && <Text tone="muted">{`And ${own.length - MAX_SHOWN} more. Type more to find the one you mean.`}</Text>}
        </Section>
      )}
      {collection.data && query !== null && (typed !== "" || barcode) && (
        <Section title={`On ${lookupSourceNames[(settled && lookup.data?.source) || "discogs"]}`}>
          {settled && lookup.data?.problem && <Text tone="muted">{lookup.data.problem}</Text>}
          {!settled || !lookup.data ? (
            <Waiting error={settled ? lookup.error : null} onRetry={lookup.refetch} />
          ) : (
            <>
              {albums.length === 0 && <Text tone="muted">Nothing that matches.</Text>}
              {albums.map((album) => (
                <FoundAlbum
                  key={`${album.albumId} ${album.pressings[0]?.sourceId}`}
                  album={album}
                  records={records}
                  onPress={() => show({ album, scanned: "barcode" in query })}
                />
              ))}
            </>
          )}
        </Section>
      )}
    </Screen>
  );
}

function ArtistCard({ artist: { key, name, records } }: { artist: Artist }) {
  const openArtist = useOpenArtist();
  const { data: photos } = useArtistPhotos();
  const { width } = useWindowDimensions();
  const owned = count(records.length, "record");
  return (
    <Pressable role="link" aria-label={`${name}, ${owned}`} onPress={() => openArtist(name)} style={styles.artist}>
      <ArtistPhoto name={name} photo={photos?.get(key) ?? null} records={records} width={width - 32} height={ARTIST_HEIGHT} large />
      <Fade height={ARTIST_HEIGHT} to="#000000" opacity={0.82} />
      <View style={styles.artistText}>
        <Text variant="heading" numberOfLines={2} style={styles.artistName}>
          {name}
        </Text>
        <Text variant="small">{owned}</Text>
      </View>
    </Pressable>
  );
}

function OwnAlbum({ records, onPress }: { records: CollectionRecord[]; onPress: () => void }) {
  const first = records[0]!;
  const years = [...new Set(records.flatMap(({ year }) => year ?? []))].sort((a, b) => a - b);
  const copies = records.reduce((sum, record) => sum + record.copies.length, 0);
  const originals = records.flatMap(({ originalYear }) => originalYear ?? []);
  const oldest = { year: years[0] ?? null, originalYear: originals.length > 0 ? Math.min(...originals) : null };
  const facts = withOriginal(known(listed(years.map(String)), count(copies, "copy", "copies")), oldest);
  return <Row cover={records.find(({ thumb }) => thumb)?.thumb ?? null} title={first.title} artist={first.artist} facts={facts} owned onPress={onPress} />;
}

function FoundAlbum({ album, records, onPress }: { album: Album; records: CollectionRecord[]; onPress: () => void }) {
  const first = album.pressings[0]!;
  const owned = useMemo(() => {
    const { exact, others } = findOwned(records, album);
    return exact.length + others.length > 0;
  }, [records, album]);
  const facts = known(first.year, labelAndNumber(first));
  return <Row cover={first.thumb} title={album.title} artist={album.artist} facts={facts} owned={owned} onPress={onPress} />;
}

interface RowProps {
  cover: string | null;
  title: string;
  artist: string;
  facts: string;
  owned: boolean;
  onPress: () => void;
}

function Row({ cover, title, artist, facts, owned, onPress }: RowProps) {
  return (
    <Pressable role="link" onPress={onPress} style={styles.row}>
      <Cover source={cover} title={title} artist={artist} size={108} />
      <View style={styles.rowText}>
        <Text variant="heading" style={styles.rowTitle} numberOfLines={2}>
          {title}
        </Text>
        <Text numberOfLines={1}>{artist}</Text>
        <Text variant="small" tone="muted" numberOfLines={1}>
          {facts}
        </Text>
        <View style={styles.verdict}>
          {owned && <Icon name="check" size={18} strokeWidth={2.6} color={color.accent} />}
          <Text variant="label" tone={owned ? "accent" : "normal"}>
            {owned ? "Yours" : "Not yours yet"}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: space.xs },
  back: { marginLeft: -10 },
  field: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 52,
    paddingLeft: 18,
    paddingRight: 4,
    borderRadius: 26,
    backgroundColor: color.paper,
  },
  input: { flex: 1, height: 52, color: color.onPaper, fontFamily: font.body, fontSize: 16 },
  footer: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  artist: { borderRadius: 4, overflow: "hidden" },
  artistText: { position: "absolute", left: 16, right: 16, bottom: 14 },
  artistName: { fontSize: 28, lineHeight: 30, letterSpacing: -0.5 },
  row: { flexDirection: "row", alignItems: "center", gap: 16 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 20, lineHeight: 23 },
  verdict: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: space.xs },
});
