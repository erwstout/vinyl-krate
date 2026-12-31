import type { CollectionRecord } from "@vinylkrate/shared";
import { Alert } from "react-native";
import { count } from "./format.ts";

/** Asks before deleting whole records. `crates`: the ones the list is filtered by, since a record's copies elsewhere go too. */
export function confirmDelete(records: CollectionRecord[], onDelete: () => void, crates: string[] = []): void {
  const all = records.flatMap((record) => record.copies);
  const copies = all.length;
  const elsewhere = crates.length === 0 ? 0 : all.filter(({ crate }) => crate === null || !crates.includes(crate)).length;
  const [only] = records;
  const title = records.length === 1 && only ? `Delete ${only.title}?` : `Delete ${count(records.length, "record")}?`;
  const what = copies === 1 ? "Your copy goes" : copies === records.length ? "Your copies go" : `All ${copies} copies go`;
  const others = elsewhere > 0 ? ` That includes ${count(elsewhere, "copy", "copies")} outside the crates you filtered by.` : "";
  Alert.alert(title, `${what}, with the condition, price and notes.${others} You can’t undo this.`, [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: onDelete },
  ]);
}
