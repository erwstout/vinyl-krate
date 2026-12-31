import { artistKey, type Copy, isSomeone, lookupSourceNames, type RecordPage } from "@vinylkrate/shared";
import { Button, color, Icon, IconButton, radius, space, Text } from "@vinylkrate/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { inReleaseOrder } from "../artists.ts";
import { confirmDelete } from "../confirmDelete.ts";
import { circleIn, Cover } from "../Cover.tsx";
import { bySide, count, formatDate, formatPrice, known, playingTime, withOriginal } from "../format.ts";
import { useOpenArtist, useOpenRecord } from "../open.ts";
import { openLink } from "../openLink.ts";
import { useDeleteRecords, useDiscogsCover, useRecordPage, useRecords } from "../queries.ts";
import { Section, useBackToTabs, Waiting } from "../Screen.tsx";
import { stay, useBackButton } from "../useBackButton.ts";

export function RecordScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { data: record, complete, error, refetch } = useRecordPage(id);
  // Here and not in the details: those go when a record is deleted before its page has loaded, and nothing would go back then.
  const remove = useDeleteRecords();
  useBackButton(remove.isPending ? stay : undefined);
  return record ? (
    <RecordDetails record={record} complete={complete} error={error} onRetry={refetch} remove={remove} />
  ) : (
    <Waiting error={error} onRetry={refetch} />
  );
}

interface RecordDetailsProps {
  record: RecordPage;
  complete: boolean;
  error: Error | null;
  onRetry: () => void;
  remove: ReturnType<typeof useDeleteRecords>;
}

function RecordDetails({ record, complete, error, onRetry, remove }: RecordDetailsProps) {
  const router = useRouter();
  const openArtist = useOpenArtist();
  // Not one screen back: the same record can be open further down.
  const back = useBackToTabs();
  const { width } = useWindowDimensions();
  const { id, title, artist, copies, tracks } = record;
  const discogsCover = useDiscogsCover(id, record.cover === null && !record.coverPending && record.source === "discogs");
  const minutes = playingTime(tracks);
  const size = Math.min(300, width * 0.77);
  const facts = [withOriginal(known(record.year, record.country), record), record.genres.join(", "), minutes === null ? "" : `${minutes} min`].filter(Boolean);

  return (
    // Nothing else opens while it is being deleted: going back afterwards would close that instead.
    <SafeAreaView
      pointerEvents={remove.isPending ? "none" : "auto"}
      edges={["top", "left", "right"]}
      style={[styles.screen, { backgroundColor: record.color ?? color.card }]}
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <IconButton icon="back" label="Back" onPress={() => router.back()} />
          <IconButton
            icon="trash"
            label="Delete this record"
            disabled={remove.isPending}
            onPress={() => confirmDelete([record], () => remove.mutate([record], { onSuccess: back }))}
          />
        </View>
        {remove.error && (
          <Text variant="small" role="alert">
            {remove.error.message}
          </Text>
        )}
        {/* The record stays on screen when loading it again fails. */}
        {error && (
          <Text variant="small" role="alert">
            {error.message}
          </Text>
        )}
        {error && !complete && <Button label="Try again" variant="quiet" onPress={onRetry} />}
        <View style={{ height: size }}>
          <Disc size={size * 0.94} left={size * 0.36} />
          <Cover source={record.cover ?? discogsCover.data?.url ?? null} preview={record.thumb} title={title} artist={artist} size={size} />
        </View>
        <View style={styles.what}>
          <Text variant="title" style={styles.title}>
            {title}
          </Text>
          {isSomeone(artist) ? (
            <Pressable role="link" aria-label={`${artist}, artist page`} onPress={() => openArtist(artist)} hitSlop={10} style={styles.artistLink}>
              <Text variant="label" style={styles.artist}>
                {artist}
              </Text>
              <Icon name="forward" size={16} strokeWidth={2.2} />
            </Pressable>
          ) : (
            <Text variant="label" style={styles.artist}>
              {artist}
            </Text>
          )}
          <Text style={styles.soft}>{facts.map((fact) => `${fact}.`).join(" ")}</Text>
        </View>
        <Section title={copies.length === 1 ? "Your copy" : `Your ${count(copies.length, "copy", "copies")}`}>
          {copies.map((copy) => (
            <CopyCard key={copy.id} copy={copy} onPress={() => router.push({ pathname: "/copy", params: { record: String(id), copy: copy.id } })} />
          ))}
          <Button label="Add another copy" icon="plus" variant="quiet" onPress={() => router.push({ pathname: "/copy", params: { record: String(id) } })} />
        </Section>
        {/* The tracks come first, so the rest waits for them: it would else move down. */}
        {(complete || error) && (
          <>
            {tracks.length > 0 && <Tracks tracks={tracks} />}
            {record.detailsPending && <Text style={styles.soft}>Discogs hasn’t sent the tracks and other details yet.</Text>}
            <Pressing record={record} />
            <MoreByArtist record={record} />
            <Credits record={record} discogsCover={discogsCover.data?.url != null} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/** The record sticking out of its sleeve. */
function Disc({ size, left }: { size: number; left: number }) {
  const circle = circleIn(size);
  return (
    <View aria-hidden style={[styles.disc, styles.center, circle(1, "#08090C"), { left, top: size * 0.03 }]}>
      <View style={[styles.center, circle(0.86, "#111216")]}>
        <View style={[styles.center, circle(0.34, color.accent)]}>
          <View style={circle(0.03, "#08090C")} />
        </View>
      </View>
    </View>
  );
}

function CopyCard({ copy, onPress }: { copy: Copy; onPress: () => void }) {
  const { recordCondition, sleeveCondition, crate, paidCents, boughtOn, boughtAt, notes } = copy;
  const facts = [
    ["Record", recordCondition],
    ["Sleeve", sleeveCondition],
    ["Crate", crate],
    ["Paid", formatPrice(paidCents)],
  ] as const;
  const bought = known(boughtOn && formatDate(boughtOn), boughtAt);
  return (
    <Pressable role="link" onPress={onPress} style={styles.card}>
      <View style={styles.cardTop}>
        <Text variant="label" style={styles.cardInk}>
          {bought ? `Bought ${bought}` : "Condition, price and notes"}
        </Text>
        <Icon name="forward" size={18} strokeWidth={2.2} color={color.onPaper} />
      </View>
      <View style={styles.cardFacts}>
        {facts.map(([name, value]) => (
          <View key={name} style={styles.cardFact}>
            <Text variant="small" style={styles.cardSoft}>
              {name}
            </Text>
            <Text variant="label" style={styles.cardInk} numberOfLines={1}>
              {value || "–"}
            </Text>
          </View>
        ))}
      </View>
      {notes && (
        <Text variant="small" style={styles.cardInk}>
          {notes}
        </Text>
      )}
    </Pressable>
  );
}

function Tracks({ tracks }: Pick<RecordPage, "tracks">) {
  return (
    <Section title="Tracks">
      {bySide(tracks).map(({ side, tracks: onSide }, i) => (
        // Sides have no ID of their own and never change places.
        // biome-ignore lint/suspicious/noArrayIndexKey: see above.
        <View key={i}>
          {side && (
            <Text variant="label" style={styles.soft}>
              Side {side}
            </Text>
          )}
          {onSide.map((track, n) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the same for tracks: titles and positions can repeat.
            <View key={n} style={styles.track}>
              {track.position !== "" && <Text style={[styles.soft, styles.position]}>{track.position}</Text>}
              <Text variant={track.position ? "body" : "label"} style={styles.trackTitle}>
                {track.title}
              </Text>
              <Text style={styles.soft}>{track.duration}</Text>
            </View>
          ))}
        </View>
      ))}
    </Section>
  );
}

function Pressing({ record }: { record: RecordPage }) {
  const facts = [
    { label: "Label", value: record.label },
    { label: "Catalog number", value: record.catalogNumber },
    { label: "Format", value: record.format },
    { label: "Country", value: record.country },
    { label: "Barcode", value: record.barcodes[0] },
    ...record.details,
  ].filter(({ value }) => value);
  if (facts.length === 0) return null;
  return (
    <Section title="This pressing">
      <View>
        {facts.map(({ label, value }) => (
          <View key={`${label} ${value}`} style={styles.fact}>
            <Text style={styles.soft}>{label}</Text>
            <Text style={styles.factValue}>{value}</Text>
          </View>
        ))}
      </View>
    </Section>
  );
}

function MoreByArtist({ record }: { record: RecordPage }) {
  const openRecord = useOpenRecord();
  const { width } = useWindowDimensions();
  const { data: records = [] } = useRecords();
  const size = (width - 40 - 10) / 2;
  const artist = artistKey(record.artist);
  const more = inReleaseOrder(records.filter((other) => other.id !== record.id && artistKey(other.artist) === artist));
  // Compilations by "Various" have nothing to do with each other.
  if (more.length === 0 || !isSomeone(record.artist)) return null;
  return (
    <Section title="More of theirs you own">
      <View style={styles.more}>
        {more.map(({ id, title, artist: by, year, originalYear, thumb }) => (
          <Pressable key={id} role="link" onPress={() => openRecord(id)} style={{ width: size }}>
            <Cover source={thumb} title={title} artist={by} size={size} style={styles.moreCover} />
            <Text variant="label">{title}</Text>
            <Text style={styles.soft}>{withOriginal(known(year), { year, originalYear })}</Text>
          </Pressable>
        ))}
      </View>
    </Section>
  );
}

/** Discogs asks for this beside its data. */
function Credits({ record, discogsCover }: { record: RecordPage; discogsCover: boolean }) {
  const { source, sourceUrl, cover } = record;
  const sourceName = source === "manual" ? null : lookupSourceNames[source];
  const text = [
    sourceName && `Data provided by ${sourceName}.`,
    cover && "Cover from the Cover Art Archive.",
    discogsCover && "Cover shown from Discogs.",
    source === "discogs" && "VinylKrate isn’t affiliated with Discogs.",
  ].filter(Boolean);
  if (text.length === 0) return null;
  return (
    <View style={styles.credits}>
      <Text variant="small" style={styles.soft}>
        {text.join(" ")}
      </Text>
      {sourceUrl && (
        <Text variant="small" role="link" style={styles.link} onPress={() => openLink(sourceUrl)}>
          See it on {sourceName}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 20, paddingBottom: 60, gap: space.xl, overflow: "hidden" },
  header: { flexDirection: "row", justifyContent: "space-between", marginHorizontal: -10, marginBottom: -space.l },
  disc: { position: "absolute" },
  center: { alignItems: "center", justifyContent: "center" },
  what: { gap: space.xs },
  title: { fontSize: 44, lineHeight: 46, letterSpacing: -1.4 },
  artistLink: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: space.xs },
  artist: { flexShrink: 1, fontSize: 17, lineHeight: 24 },
  soft: { color: "rgba(243,241,234,.74)" },
  card: { padding: 16, gap: 10, borderRadius: radius.card, backgroundColor: color.paper },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.s },
  cardFacts: { flexDirection: "row", justifyContent: "space-between", gap: space.m },
  cardFact: { flexShrink: 1 },
  cardInk: { color: color.onPaper },
  cardSoft: { color: color.onPaperMuted },
  track: { flexDirection: "row", alignItems: "center", gap: space.m, minHeight: 40, paddingVertical: space.xs },
  position: { minWidth: 28 },
  trackTitle: { flex: 1 },
  fact: { flexDirection: "row", justifyContent: "space-between", gap: 16, paddingVertical: 11, borderTopWidth: 1, borderTopColor: "rgba(243,241,234,.14)" },
  factValue: { flex: 1, textAlign: "right" },
  more: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  moreCover: { marginBottom: space.s },
  credits: { gap: space.s },
  link: { textDecorationLine: "underline", paddingVertical: space.s },
});
