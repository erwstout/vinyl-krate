import type { CollectionRecord } from "@vinylkrate/shared";
import { Button, color, IconButton, space, Text } from "@vinylkrate/ui";
import { Redirect, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useChecking } from "../Checking.tsx";
import { Cover } from "../Cover.tsx";
import { choosePressing } from "../choosePressing.ts";
import { type Checked, verdictOn } from "../ownership.ts";
import { useOpenRecord } from "../open.ts";
import { useAddWant, useRecords, useWants } from "../queries.ts";
import { isKept } from "../kept.ts";
import { useBackToTabs, Waiting } from "../Screen.tsx";
import { wantStatus } from "../wantlist.ts";

/** Orange: you own it. White: you don't. Readable at arm's length. */
export function ResultScreen() {
  const { checked } = useChecking();
  const collection = useRecords();
  const { data: records, error, refetch } = collection;
  // Android can end the app in the background and come back to this screen without what was found.
  if (!checked) return <Redirect href="/" />;
  // Never says "not yours" before it knows the collection.
  if (!records || (isKept(collection) && verdictOn(checked, records)?.owned.length === 0)) return <Waiting error={error} onRetry={refetch} />;
  return <Result checked={checked} records={records} />;
}

function Result({ checked, records }: { checked: Checked; records: CollectionRecord[] }) {
  const router = useRouter();
  const openRecord = useOpenRecord();
  const close = useBackToTabs();
  const { setChosen } = useChecking();
  const { width } = useWindowDimensions();
  const wantlist = useWants();
  const wants = isKept(wantlist) ? undefined : wantlist.data;
  const loadingWants = wants === undefined && wantlist.isFetching;
  const addWant = useAddWant();
  const verdict = verdictOn(checked, records);
  if (!verdict) return <Redirect href="/" />;

  const { headline, text, title, artist, owned } = verdict;
  const [mine] = owned;
  const album = "album" in checked ? checked.album : null;
  const cover = mine?.cover ?? album?.pressings.find((pressing) => pressing.cover)?.cover ?? null;

  // Unknown while loading, or when it couldn't: better silent than wrong.
  const wanted = "album" in checked && wants ? wantStatus(checked, wants) : null;
  const showWantlist = () => {
    close();
    router.navigate("/wantlist");
  };
  const want = () => {
    const [first] = album?.pressings ?? [];
    if (first) addWant.mutate({ source: first.source, sourceId: first.sourceId }, { onSuccess: showWantlist });
  };

  const add = () => {
    if (!album) return;
    const [only, another] = album.pressings;
    // One scanned pressing is the one. A search may have missed others.
    if (only && !another && "scanned" in checked && checked.scanned) {
      setChosen(choosePressing(only));
      router.push("/copy");
    } else router.push("/pressing");
  };
  const addCopy = () => (album ? add() : mine && router.push({ pathname: "/copy", params: { record: String(mine.id) } }));

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: mine ? color.accent : color.paper }]}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.content}>
        <IconButton icon="close" label="Close" color={color.onPaper} onPress={close} style={styles.close} />
        <Text variant="title" style={styles.headline} role="heading">
          {/* The last word on its own line, so it can be this large. */}
          {headline.replace(/ (?=\S+$)/, "\n")}
        </Text>
        <Cover source={cover} title={title} artist={artist} size={Math.min(262, width * 0.67)} />
        <View style={styles.what}>
          <Text variant="heading" style={styles.title}>
            {title}
          </Text>
          <Text variant="label" style={styles.ink}>
            {artist}
          </Text>
        </View>
        <Text style={styles.ink}>{[text, (!mine || wanted?.listed) && wanted?.text].filter(Boolean).join(" ")}</Text>
        {addWant.error && (
          <Text variant="label" style={styles.ink} role="alert">
            {addWant.error.message}
          </Text>
        )}
      </ScrollView>
      <View style={styles.buttons}>
        {mine ? (
          <>
            <Button label="Check another" icon="addOrCheck" variant="dark" onPress={() => router.dismissTo("/add")} />
            <View style={styles.pair}>
              <Button label="See record" variant="darkQuiet" onPress={() => openRecord(mine.id)} style={styles.half} />
              <Button label="Add a copy" variant="darkQuiet" onPress={addCopy} style={styles.half} />
            </View>
          </>
        ) : (
          <>
            <Button label="Add to collection" icon="plus" variant="dark" disabled={addWant.isPending} onPress={add} />
            <View style={styles.pair}>
              {wanted?.listed ? (
                <Button label="See wantlist" variant="darkQuiet" onPress={showWantlist} style={styles.half} />
              ) : (
                <Button label="Want it" variant="darkQuiet" busy={addWant.isPending} disabled={loadingWants} onPress={want} style={styles.half} />
              )}
              <Button label="Check another" variant="darkQuiet" onPress={() => router.dismissTo("/add")} style={styles.half} />
            </View>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, paddingTop: space.s, gap: space.l },
  close: { marginLeft: -10 },
  headline: { color: color.onPaper, fontSize: 68, lineHeight: 62, letterSpacing: -2.8, paddingTop: 6 },
  what: { gap: 2 },
  title: { color: color.onPaper, fontSize: 24, lineHeight: 28 },
  ink: { color: color.onPaper },
  buttons: { padding: 20, paddingTop: space.s, gap: 10 },
  pair: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
});
