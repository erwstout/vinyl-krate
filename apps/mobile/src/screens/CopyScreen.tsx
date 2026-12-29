import {
  type AddRecord,
  type Condition,
  type Copy,
  type CopyFields,
  conditionNames,
  conditions,
  emptyCopy,
  MAX_PAID_CENTS,
  type RecordPage,
} from "@vinylkrate/shared";
import { Button, Chip, color, space, Text, TextField } from "@vinylkrate/ui";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { randomUUID } from "expo-crypto";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { type Chosen, useChecking } from "../Checking.tsx";
import { choices } from "../collection.ts";
import { Cover } from "../Cover.tsx";
import { formatDate, formatPrice, known, parsePrice, toDate, toIso, withOriginal } from "../format.ts";
import { useAddCopy, useAddRecord, useDeleteCopy, useRecord, useRecords, useUpdateCopy } from "../queries.ts";
import { Screen, useBackToTabs, Waiting } from "../Screen.tsx";

/**
 * "Your copy": changes a copy (record and copy given), adds one to a record in
 * the collection (record given), or adds what was just found.
 */
export function CopyScreen() {
  const { record, copy } = useLocalSearchParams<{ record?: string; copy?: string }>();
  const { chosen } = useChecking();
  if (record) return <OwnedRecord recordId={Number(record)} copyId={copy} />;
  return chosen ? <NewRecord chosen={chosen} /> : <Redirect href="/" />;
}

/** Goes to a record's page, with only the tabs behind it. */
function useShowRecord() {
  const router = useRouter();
  const back = useBackToTabs();
  return (id: number) => {
    back();
    router.push({ pathname: "/record/[id]", params: { id: String(id) } });
  };
}

function NewRecord({ chosen }: { chosen: Chosen }) {
  const add = useAddRecord();
  const showRecord = useShowRecord();
  const save = (copy: AddRecord["copy"]) => add.mutate({ release: chosen.release, copy }, { onSuccess: ({ id }) => showRecord(id) });
  return <CopyForm about={chosen} saving={add.isPending} error={add.error} onSave={save} />;
}

function OwnedRecord({ recordId, copyId }: { recordId: number; copyId?: string }) {
  const { data: record, error, refetch } = useRecord(recordId);
  if (!record) return <Waiting error={error} onRetry={refetch} />;
  const copy = record.copies.find(({ id }) => id === copyId);
  if (copy) return <ExistingCopy record={record} copy={copy} />;
  return copyId ? <GoneCopy /> : <AnotherCopy record={record} />;
}

/** Someone else in the household can delete it. Never a blank form in its place: saving that would add a copy. */
function GoneCopy() {
  return (
    <Screen title="This copy is gone">
      <Text tone="muted">It isn’t in your collection any more.</Text>
    </Screen>
  );
}

const about = (record: RecordPage) => {
  const { title, artist, year, catalogNumber, cover } = record;
  return { title, artist, facts: withOriginal(known(year, catalogNumber), record), cover };
};

function AnotherCopy({ record }: { record: RecordPage }) {
  const add = useAddCopy();
  const showRecord = useShowRecord();
  const save = (copy: AddRecord["copy"]) => add.mutate({ recordId: record.id, copy }, { onSuccess: () => showRecord(record.id) });
  return <CopyForm about={about(record)} saving={add.isPending} error={add.error} onSave={save} />;
}

function ExistingCopy({ record, copy }: { record: RecordPage; copy: Copy }) {
  const router = useRouter();
  const back = useBackToTabs();
  const update = useUpdateCopy();
  const remove = useDeleteCopy();
  const last = record.copies.length === 1;
  const confirm = () =>
    Alert.alert("Delete this copy?", last ? "It is your only one, so the record leaves your collection." : "Your other copies stay.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => remove.mutate(copy.id, { onSuccess: () => (last ? back() : router.back()) }) },
    ]);
  return (
    <CopyForm
      about={about(record)}
      copy={copy}
      saving={update.isPending || remove.isPending}
      error={update.error ?? remove.error}
      onSave={({ id, ...fields }) => update.mutate({ id, fields }, { onSuccess: () => router.back() })}
      onDelete={confirm}
    />
  );
}

interface CopyFormProps {
  about: Pick<Chosen, "title" | "artist" | "facts" | "cover">;
  /** The copy to change. Without one the form is for a new copy. */
  copy?: Copy;
  saving: boolean;
  error: Error | null;
  onSave: (copy: AddRecord["copy"]) => void;
  onDelete?: () => void;
}

function CopyForm({ about, copy, saving, error, onSave, onDelete }: CopyFormProps) {
  const router = useRouter();
  const { data: records = [] } = useRecords();
  // Made once, so trying again after a lost answer doesn't add a second copy.
  const [id] = useState(() => copy?.id ?? randomUUID());
  const [fields, setFields] = useState<CopyFields>(() => {
    if (!copy) return emptyCopy;
    const { id: _id, addedAt: _addedAt, ...own } = copy;
    return own;
  });
  const [price, setPrice] = useState(formatPrice(fields.paidCents));
  const [priceError, setPriceError] = useState<string | null>(null);
  const set = (change: Partial<CopyFields>) => setFields((now) => ({ ...now, ...change }));
  const { crates } = choices(records);

  const save = () => {
    const paidCents = parsePrice(price);
    if (paidCents === undefined) return setPriceError("Only a number, such as 24.50");
    if (paidCents !== null && paidCents > MAX_PAID_CENTS) return setPriceError("That is more than VinylKrate can keep");
    onSave({ ...fields, paidCents, id });
  };
  const pickDate = () =>
    DateTimePickerAndroid.open({
      value: fields.boughtOn ? toDate(fields.boughtOn) : new Date(),
      maximumDate: new Date(),
      onValueChange: (_event, date) => set({ boughtOn: toIso(date) }),
    });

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
        <Cover source={about.cover} title={about.title} artist={about.artist} size={112} />
        <View style={styles.aboutText}>
          <Text variant="title" style={styles.title}>
            Your copy
          </Text>
          <Text tone="muted">{`${about.title}, ${about.artist}`}</Text>
          {about.facts !== "" && <Text tone="muted">{about.facts}</Text>}
        </View>
      </View>
      <Grades label="Record" value={fields.recordCondition} onChange={(recordCondition) => set({ recordCondition })} />
      <Grades label="Sleeve" value={fields.sleeveCondition} onChange={(sleeveCondition) => set({ sleeveCondition })} />
      <View style={styles.pair}>
        <View style={styles.half}>
          <TextField
            label="Paid"
            value={price}
            error={priceError}
            inputMode="decimal"
            onChangeText={(text) => {
              setPrice(text);
              setPriceError(null);
            }}
          />
        </View>
        <View style={[styles.half, styles.field]}>
          <Text variant="label">Bought on</Text>
          <Pressable role="button" aria-label="Bought on" onPress={pickDate} style={styles.date}>
            <Text tone={fields.boughtOn ? "normal" : "muted"}>{fields.boughtOn ? formatDate(fields.boughtOn) : "Pick a day"}</Text>
          </Pressable>
        </View>
      </View>
      <TextField label="Bought at" value={fields.boughtAt ?? ""} onChangeText={(boughtAt) => set({ boughtAt })} autoCapitalize="words" maxLength={200} />
      <View style={styles.field}>
        <TextField label="Crate" value={fields.crate ?? ""} onChangeText={(crate) => set({ crate })} autoCapitalize="sentences" maxLength={100} />
        {crates.length > 0 && (
          <View style={styles.crates}>
            {crates.map((crate) => (
              <Chip key={crate} label={crate} selected={fields.crate === crate} onPress={() => set({ crate: fields.crate === crate ? null : crate })} />
            ))}
          </View>
        )}
      </View>
      <TextField label="Notes" value={fields.notes ?? ""} onChangeText={(notes) => set({ notes })} multiline maxLength={5000} />
      {onDelete && <Button label="Delete this copy" variant="quiet" disabled={saving} onPress={onDelete} />}
    </Screen>
  );
}

/** Pressing the chosen grade again clears it. */
function Grades({ label, value, onChange }: { label: string; value: Condition | null; onChange: (value: Condition | null) => void }) {
  return (
    <View style={styles.field}>
      <View style={styles.gradesHeader}>
        <Text variant="label">{label}</Text>
        <Text tone="muted">{value ? conditionNames[value] : "Not graded"}</Text>
      </View>
      <View style={styles.grades}>
        {conditions.map((grade) => {
          const on = grade === value;
          return (
            <Pressable
              key={grade}
              role="button"
              aria-label={`${label}: ${conditionNames[grade]}`}
              aria-selected={on}
              onPress={() => onChange(on ? null : grade)}
              style={[styles.grade, on && styles.gradeOn]}
            >
              <Text variant="label" style={on && styles.gradeOnText}>
                {grade}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", justifyContent: "space-between" },
  headerButton: { minHeight: 44, minWidth: 88 },
  about: { flexDirection: "row", alignItems: "flex-end", gap: 16 },
  aboutText: { flex: 1 },
  title: { fontSize: 30, lineHeight: 34 },
  field: { gap: space.s },
  gradesHeader: { flexDirection: "row", justifyContent: "space-between" },
  grades: { flexDirection: "row", gap: 4 },
  grade: { flex: 1, height: 46, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: color.surface },
  gradeOn: { backgroundColor: color.accent },
  gradeOnText: { color: color.onAccent },
  pair: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  date: { minHeight: 52, paddingHorizontal: 16, borderRadius: 14, justifyContent: "center", backgroundColor: color.surface },
  crates: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
