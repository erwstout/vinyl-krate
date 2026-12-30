import { MAX_WANT_NOTES, type Pressing, type Want } from "@vinylkrate/shared";
import { Button, Chip, space, Text, TextField } from "@vinylkrate/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { Form, usePrice } from "../Form.tsx";
import { PressingList } from "../PressingList.tsx";
import { useDeleteWant, useUpdateWant, useWants } from "../queries.ts";
import { Screen, Waiting } from "../Screen.tsx";
import { toAlbum } from "../wantlist.ts";

/** What someone is looking for exactly. */
export function WantScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { data: wants, isStale, error, refetch } = useWants();
  // Starting from an older list, saving would undo what others changed since. Once open, the form stays while the list ages.
  const [ready, setReady] = useState(!isStale);
  if (!ready && !isStale) setReady(true);
  if (!wants || !ready) return <Waiting error={error} onRetry={refetch} />;
  const want = wants.find((one) => one.id === id);
  return want ? <WantForm want={want} /> : <GoneWant />;
}

/** Someone else in the household can have found it. */
function GoneWant() {
  return (
    <Screen title="Not on your wantlist">
      <Text tone="muted">This record was found or removed.</Text>
    </Screen>
  );
}

function WantForm({ want }: { want: Want }) {
  const router = useRouter();
  const update = useUpdateWant();
  const remove = useDeleteWant();
  const [anyPressing, setAnyPressing] = useState(want.anyPressing);
  const [picked, setPicked] = useState<Pressing>(want);
  const price = usePrice(want.maxCents);
  const [notes, setNotes] = useState(want.notes ?? "");
  const { id, title, artist } = want;
  const saving = update.isPending || remove.isPending;

  const save = () => {
    const maxCents = price.read();
    if (maxCents === undefined) return;
    const { source, sourceId } = picked;
    const pressing = anyPressing || sourceId === want.sourceId ? undefined : { source, sourceId };
    update.mutate({ id, fields: { anyPressing, maxCents, notes, pressing } }, { onSuccess: () => router.back() });
  };
  const confirm = () =>
    Alert.alert("Remove from your wantlist?", "What you filled in here goes with it.", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => remove.mutate(id, { onSuccess: () => router.back() }) },
    ]);

  return (
    <Form about={{ title, artist, cover: want.thumb }} heading={title} lines={[artist]} saving={saving} error={update.error ?? remove.error} onSave={save}>
      <TextField label="Pay up to" {...price.field} />
      <TextField label="Notes" value={notes} onChangeText={setNotes} multiline maxLength={MAX_WANT_NOTES} />
      <View style={styles.field}>
        <Text variant="label">Looking for</Text>
        <View style={styles.chips}>
          <Chip label="Any pressing" selected={anyPressing} onPress={() => setAnyPressing(true)} />
          <Chip label="One pressing" selected={!anyPressing} onPress={() => setAnyPressing(false)} />
        </View>
        {!anyPressing && <PressingList album={toAlbum(want)} all picked={picked} onPick={setPicked} />}
      </View>
      <Button label="Remove from wantlist" variant="quiet" disabled={saving} onPress={confirm} />
    </Form>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.m },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
