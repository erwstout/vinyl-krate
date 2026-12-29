import { MAX_PAID_CENTS, type Want } from "@vinylkrate/shared";
import { Button, Chip, space, Text, TextField } from "@vinylkrate/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Cover } from "../Cover.tsx";
import { formatPrice, known, labelAndNumber, parsePrice, withOriginal } from "../format.ts";
import { useDeleteWant, useUpdateWant, useWants } from "../queries.ts";
import { Screen, Waiting } from "../Screen.tsx";
import { pressingFacts } from "../wantlist.ts";

/** What someone is looking for exactly. */
export function WantScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { data: wants, error, refetch } = useWants();
  if (!wants) return <Waiting error={error} onRetry={refetch} />;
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
  const [price, setPrice] = useState(formatPrice(want.maxCents));
  const [priceError, setPriceError] = useState<string | null>(null);
  const [notes, setNotes] = useState(want.notes ?? "");
  const { id, title, artist } = want;
  const saving = update.isPending || remove.isPending;
  const error = update.error ?? remove.error;

  const save = () => {
    const maxCents = parsePrice(price);
    if (maxCents === undefined) return setPriceError("Only a number, such as 24.50");
    if (maxCents !== null && maxCents > MAX_PAID_CENTS) return setPriceError("That is more than VinylKrate can keep");
    update.mutate({ id, fields: { anyPressing, maxCents, notes } }, { onSuccess: () => router.back() });
  };

  return (
    <Screen
      header={
        <View style={styles.header}>
          <Button label="Cancel" variant="quiet" onPress={() => router.back()} style={styles.headerButton} />
          <Button label="Save" busy={saving} onPress={save} style={styles.headerButton} />
        </View>
      }
    >
      {error && (
        <Text tone="danger" role="alert">
          {error.message}
        </Text>
      )}
      <View style={styles.about}>
        <Cover source={want.thumb} title={title} artist={artist} size={112} />
        <View style={styles.aboutText}>
          <Text variant="title" style={styles.title} numberOfLines={3}>
            {title}
          </Text>
          <Text tone="muted">{artist}</Text>
        </View>
      </View>
      <View style={styles.field}>
        <Text variant="label">Looking for</Text>
        <View style={styles.chips}>
          <Chip label="Any pressing" selected={anyPressing} onPress={() => setAnyPressing(true)} />
          <Chip label="Only this one" selected={!anyPressing} onPress={() => setAnyPressing(false)} />
        </View>
        {!anyPressing && (
          <Text variant="small" tone="muted">
            {withOriginal(known(pressingFacts(want), labelAndNumber(want)), want) || "Nothing more is known about this pressing."}
          </Text>
        )}
      </View>
      <TextField
        label="Pay up to"
        value={price}
        error={priceError}
        inputMode="decimal"
        onChangeText={(text) => {
          setPrice(text);
          setPriceError(null);
        }}
      />
      <TextField label="Notes" value={notes} onChangeText={setNotes} multiline maxLength={500} />
      <Button label="Remove from wantlist" variant="quiet" disabled={saving} onPress={() => remove.mutate(id, { onSuccess: () => router.back() })} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", justifyContent: "space-between" },
  headerButton: { minHeight: 44, minWidth: 88 },
  about: { flexDirection: "row", alignItems: "flex-end", gap: 16 },
  aboutText: { flex: 1 },
  title: { fontSize: 30, lineHeight: 34 },
  field: { gap: space.s },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
