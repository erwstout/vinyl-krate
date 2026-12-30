import { artistKey, type CollectionRecord, type PhotoCredit, type Want } from "@vinylkrate/shared";
import { color, IconButton, space, Text } from "@vinylkrate/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArtistPhoto, Fade } from "../ArtistPhoto.tsx";
import { copiesText, inReleaseOrder, listArtists, nameSize, ownedText, wantsBy } from "../artists.ts";
import { Cover } from "../Cover.tsx";
import { known, withOriginal } from "../format.ts";
import { isKept } from "../kept.ts";
import { openLink } from "../openLink.ts";
import { useOpenRecord } from "../open.ts";
import { useArtistPhotos, useDiscogsArtist, useRecords, useWants } from "../queries.ts";
import { Section, Waiting } from "../Screen.tsx";
import { lookingFor } from "../wantlist.ts";

/** How far the name goes on below the photo. */
const BELOW = 28;

export function ArtistScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ name?: string | string[] }>();
  // A link from outside the app can have none, or several.
  const asked = [params.name ?? ""].flat()[0] ?? "";
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const collection = useRecords();
  const { data: records, error, refetch } = collection;
  const wants = useWants();
  const photos = useArtistPhotos();
  const key = artistKey(asked);
  const artist = useMemo(() => listArtists(records ?? []).find((one) => one.key === key), [records, key]);
  const photo = photos.data?.get(key) ?? null;
  // Not while the server may still answer with a stored one.
  const discogs = useDiscogsArtist(
    artist?.records.find(({ source }) => source === "discogs")?.id,
    photo === null && !(photos.isPending || (isKept(photos) && photos.isFetching)),
  );

  if (!records) return <Waiting error={error} onRetry={refetch} />;
  const own = artist?.records ?? [];
  const wanted = wantsBy(key, wants.data ?? []);
  const name = artist?.name ?? asked;
  const size = nameSize(name, width - 32);
  const photoHeight = Math.round(width * 1.25);
  const discogsPhoto = photo ? null : (discogs.data?.url ?? null);
  return (
    <View style={styles.screen}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        <View style={[styles.top, { minHeight: photoHeight + BELOW }]}>
          <View style={styles.photo}>
            <ArtistPhoto name={name} photo={photo} discogs={discogsPhoto} records={own} width={width} height={photoHeight} large />
            <Fade height={photoHeight / 2} to={color.background} />
          </View>
          <Text variant="title" style={{ fontSize: size, lineHeight: size * 0.95, letterSpacing: size * -0.035 }}>
            {name}
          </Text>
          <Text>{own.length > 0 ? ownedText(own) : isKept(collection) ? "" : "Nothing in your collection"}</Text>
        </View>
        <View style={styles.content}>
          {own.length > 0 && (
            <Section title="In your collection">
              {inReleaseOrder(own).map((record) => (
                <Owned key={record.id} record={record} />
              ))}
            </Section>
          )}
          {wanted.length > 0 && (
            <Section title="On your wantlist">
              {wanted.map((want) => (
                <Wanted key={want.id} want={want} />
              ))}
            </Section>
          )}
          {photo && <Credit credit={photo.credit} />}
          {discogsPhoto && (
            <Text variant="small" tone="muted">
              Photo shown from Discogs. VinylKrate isn’t affiliated with Discogs.
            </Text>
          )}
        </View>
      </ScrollView>
      <IconButton icon="back" label="Back" onPress={() => router.back()} style={[styles.back, { top: insets.top + space.s }]} />
    </View>
  );
}

function Owned({ record }: { record: CollectionRecord }) {
  const openRecord = useOpenRecord();
  const { id, title, artist, thumb } = record;
  const years = withOriginal(known(record.year), record);
  return (
    <Pressable role="link" onPress={() => openRecord(id)} style={styles.owned}>
      <Cover source={thumb} title={title} artist={artist} size={132} />
      <View style={styles.ownedText}>
        {years !== "" && (
          <Text variant="small" tone="muted">
            {years}
          </Text>
        )}
        <Text variant="heading" numberOfLines={3} style={styles.recordTitle}>
          {title}
        </Text>
        <Text variant="small" tone="muted" style={styles.copies}>
          {copiesText(record)}
        </Text>
      </View>
    </Pressable>
  );
}

function Wanted({ want }: { want: Want }) {
  const router = useRouter();
  const { id, title, artist, thumb } = want;
  return (
    <Pressable role="link" onPress={() => router.push({ pathname: "/want/[id]", params: { id: String(id) } })} style={styles.wanted}>
      <Cover source={thumb} title={title} artist={artist} size={64} />
      <View style={styles.wantedText}>
        <Text variant="label" numberOfLines={2}>
          {title}
        </Text>
        {lookingFor(want).map((line) => (
          <Text key={line} variant="small" tone="muted" numberOfLines={1}>
            {line}
          </Text>
        ))}
      </View>
    </Pressable>
  );
}

/** Free licenses ask for the photographer and the license beside the photo. */
function Credit({ credit: { author, license, licenseUrl, pageUrl } }: { credit: PhotoCredit }) {
  return (
    <Text variant="small" tone="muted">
      Photo{author ? ` by ${author}` : ""}, from{" "}
      <Text variant="small" role="link" style={styles.link} onPress={() => openLink(pageUrl)}>
        Wikimedia Commons
      </Text>
      ,{" "}
      {licenseUrl ? (
        <Text variant="small" role="link" style={styles.link} onPress={() => openLink(licenseUrl)}>
          {license}
        </Text>
      ) : (
        license
      )}
      .
    </Text>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { justifyContent: "flex-end", paddingHorizontal: 16, gap: space.m },
  photo: { position: "absolute", left: 0, top: 0 },
  content: { paddingHorizontal: 16, paddingTop: 30, gap: 30 },
  back: { position: "absolute", left: 10, backgroundColor: "rgba(13,14,18,.6)" },
  owned: { flexDirection: "row", alignItems: "flex-end", gap: 16 },
  ownedText: { flex: 1, paddingBottom: space.xs },
  recordTitle: { fontSize: 22, lineHeight: 24, letterSpacing: -0.3 },
  copies: { marginTop: 6 },
  wanted: { flexDirection: "row", alignItems: "center", gap: 14 },
  wantedText: { flex: 1 },
  link: { color: color.text, textDecorationLine: "underline" },
});
