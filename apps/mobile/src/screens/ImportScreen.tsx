import type { DiscogsImport, ImportChoice } from "@vinylkrate/shared";
import { Button, Chip, color, font, IconButton, space, Text } from "@vinylkrate/ui";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Cover } from "../Cover.tsx";
import { count } from "../format.ts";
import { useAddImport, useDiscogs, useImport, useStartImport } from "../queries.ts";
import { Screen, useBackToTabs, Waiting } from "../Screen.tsx";

/** Copies the owner's Discogs collection, once: read it, show what would be added, add it. */
export function ImportScreen() {
  const { data: discogs, error, refetch } = useDiscogs();
  if (!discogs) return <Waiting error={error} onRetry={refetch} />;
  return discogs.username === null ? <NoToken /> : <Import />;
}

function NoToken() {
  const router = useRouter();
  return (
    <Screen title="Import from Discogs" footer={<Button label="Add your Discogs token" onPress={() => router.push("/discogs")} />}>
      <Text tone="muted">VinylKrate needs your personal Discogs token to see your collection there. It is free.</Text>
    </Screen>
  );
}

function Import() {
  const { mutate: start, isSuccess: started, error: startError } = useStartImport();
  const add = useAddImport();
  const { data: state, error, refetch } = useImport(started && !add.isSuccess);
  // What was read before may be old, so every visit reads it again.
  useEffect(() => start(), [start]);
  // Before anything the server says now: it may have restarted, or someone else may be importing.
  if (add.data) return <Added added={add.data.added} />;
  const problem = startError?.message ?? (started && state?.status === "failed" ? state.problem : null);
  if (problem !== null) {
    return (
      <Screen title="Import from Discogs" footer={<Button label="Try again" onPress={() => start()} />}>
        <Text role="alert">{problem}</Text>
      </Screen>
    );
  }
  if (!started || !state || state.status === "failed") return <Waiting error={started ? error : null} onRetry={refetch} />;
  return state.status === "reading" ? <Reading state={state} error={error} /> : <Review state={state} add={add} />;
}

function Reading({ state: { read, total }, error }: { state: Extract<DiscogsImport, { status: "reading" }>; error: Error | null }) {
  return (
    <Screen title="Reading your Discogs collection">
      <Text tone="muted">{total === null ? "Asking Discogs what you have." : `${read} of ${total} so far. Nothing is added yet.`}</Text>
      {/* It keeps asking, so this goes away by itself. */}
      {error ? (
        <Text tone="danger" role="alert">
          {error.message}
        </Text>
      ) : (
        <ActivityIndicator size="large" aria-label="Loading" />
      )}
    </Screen>
  );
}

function Review({ state, add }: { state: Extract<DiscogsImport, { status: "ready" }>; add: ReturnType<typeof useAddImport> }) {
  const { id, total, ready, here, choices, unreadable, thumbs } = state;
  const router = useRouter();
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());

  // Someone else can have added one meanwhile, and then it isn't a choice any more.
  const taken = choices.filter(({ instanceId }) => chosen.has(instanceId)).map(({ instanceId }) => instanceId);
  const adding = ready + taken.length;
  const all = taken.length === choices.length;
  const toggle = (instanceId: number) => {
    const next = new Set(chosen);
    if (!next.delete(instanceId)) next.add(instanceId);
    setChosen(next);
  };
  const header = (
    <View style={styles.header}>
      <IconButton icon="close" label="Cancel import" onPress={() => router.back()} style={styles.close} />
      <Text variant="title">Found {count(total, "record")} on Discogs</Text>
      <Text tone="muted">
        {total === 0 ? "Your collection there is empty." : "This copies them once, with your grades, folders and notes. Nothing on Discogs changes."}
      </Text>
      <Thumbs thumbs={thumbs} />
      {total > 0 && (
        <View style={styles.numbers}>
          <Total name="Ready to add" value={ready} />
          <Total name="Need a look" value={choices.length} accent={choices.length > 0} />
          <Total name="Already here" value={here} />
        </View>
      )}
      {unreadable > 0 && <Text tone="danger">{count(unreadable, "record")} couldn’t be read, so you’ll have to add those yourself.</Text>}
      {choices.length > 0 && (
        <View style={styles.choicesTop}>
          <Text variant="heading" style={styles.choicesTitle}>
            Need a look
          </Text>
          <Chip label={all ? "Leave all out" : "Add all"} onPress={() => setChosen(all ? new Set() : new Set(choices.map(({ instanceId }) => instanceId)))} />
        </View>
      )}
    </View>
  );
  return (
    <SafeAreaView style={styles.screen}>
      <FlatList
        showsVerticalScrollIndicator={false}
        data={choices}
        keyExtractor={({ instanceId }) => String(instanceId)}
        extraData={chosen}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        renderItem={({ item }) => <Choice choice={item} chosen={chosen.has(item.instanceId)} onPress={() => toggle(item.instanceId)} />}
      />
      <View style={styles.footer}>
        {add.error && (
          <Text variant="small" tone="danger" role="alert">
            {add.error.message}
          </Text>
        )}
        {ready + choices.length > 0 ? (
          <Button label={`Add ${count(adding, "record")}`} busy={add.isPending} disabled={adding === 0} onPress={() => add.mutate({ id, chosen: taken })} />
        ) : (
          <Button label="Done" onPress={() => router.back()} />
        )}
      </View>
    </SafeAreaView>
  );
}

function Choice({ choice: { title, artist, thumb, reason }, chosen, onPress }: { choice: ImportChoice; chosen: boolean; onPress: () => void }) {
  return (
    <View style={styles.choice}>
      <Cover source={thumb} title={title} artist={artist} size={72} />
      <View style={styles.choiceText}>
        <Text variant="label" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="small" tone="muted" numberOfLines={1}>
          {artist}
        </Text>
        <Text variant="small" tone="muted" numberOfLines={2}>
          {reason}
        </Text>
      </View>
      <Chip label={chosen ? "Adding" : "Add"} selected={chosen} aria-label={`Add ${title} by ${artist}`} onPress={onPress} />
    </View>
  );
}

const COLUMNS = 9;
const GAP = 2;

/** A taste of what is coming, straight from Discogs. Only whole rows. */
function Thumbs({ thumbs }: { thumbs: string[] }) {
  const { width } = useWindowDimensions();
  const size = (width - 32 - (COLUMNS - 1) * GAP) / COLUMNS;
  const shown = thumbs.slice(0, thumbs.length - (thumbs.length % COLUMNS));
  if (shown.length === 0) return null;
  return (
    <View aria-hidden style={styles.thumbs}>
      {shown.map((thumb, i) => (
        // Two copies have the same picture, and they never change places.
        // biome-ignore lint/suspicious/noArrayIndexKey: see above.
        <Image key={i} source={thumb} alt="" cachePolicy="memory" style={{ width: size, height: size, backgroundColor: color.surface }} />
      ))}
    </View>
  );
}

function Total({ name, value, accent = false }: { name: string; value: number; accent?: boolean }) {
  return (
    <View style={styles.total}>
      <Text tone={accent ? "accent" : "normal"} style={styles.number}>
        {value}
      </Text>
      <Text variant="small" tone="muted">
        {name}
      </Text>
    </View>
  );
}

/** Discogs gives the details of one record a second. */
const minutesFor = (records: number) => Math.ceil((records * 1.1) / 60);

function Added({ added }: { added: number }) {
  const back = useBackToTabs();
  return (
    // Without a back button: the import behind it is done.
    <Screen title={`Added ${count(added, "record")}`} header={<View />} footer={<Button label="See your collection" onPress={back} />}>
      {added > 0 && (
        <Text tone="muted">
          Their tracks and details follow in about {count(minutesFor(added), "minute")}, and covers take a while longer. You can close the app: your server does
          the work.
        </Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: space.m },
  header: { gap: space.l },
  close: { marginLeft: -10, marginBottom: -space.m },
  thumbs: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  numbers: { flexDirection: "row", gap: 10 },
  total: { flex: 1 },
  number: { fontFamily: font.display, fontWeight: "800", fontSize: 32, lineHeight: 36 },
  choicesTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  choicesTitle: { fontSize: 22, lineHeight: 27 },
  choice: { flexDirection: "row", alignItems: "center", gap: 14 },
  choiceText: { flex: 1 },
  footer: { padding: 16, paddingTop: space.s, gap: 10 },
});
