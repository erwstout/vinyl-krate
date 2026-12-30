import { MAX_CATALOG_NUMBER, MAX_LABEL, MAX_TITLE, manualRecordSchema } from "@vinylkrate/shared";
import { Button, Text, TextField } from "@vinylkrate/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useChecking } from "../Checking.tsx";
import { known } from "../format.ts";
import { Screen } from "../Screen.tsx";

/** For records no lookup knows. */
export function ByHandScreen() {
  const router = useRouter();
  const { setChosen } = useChecking();
  const [fields, setFields] = useState({ title: "", artist: "", label: "", catalogNumber: "", year: "" });
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const field = (name: keyof typeof fields) => ({
    value: fields[name],
    error: errors[name],
    onChangeText: (text: string) => {
      setFields((now) => ({ ...now, [name]: text }));
      setErrors((now) => ({ ...now, [name]: undefined }));
    },
  });

  const next = () => {
    const parsed = manualRecordSchema.safeParse({ ...fields, year: fields.year.trim() ? Number(fields.year) : null });
    if (!parsed.success) return setErrors(Object.fromEntries(parsed.error.issues.map(({ path, message }) => [String(path[0]), message])));
    const { title, artist, year, catalogNumber } = parsed.data;
    setChosen({ release: { source: "manual", ...parsed.data }, title, artist, facts: known(year, catalogNumber), cover: null });
    router.push("/copy");
  };
  return (
    <Screen title="Add by hand" footer={<Button label="Next" onPress={next} />}>
      <Text tone="muted">For a record that no search finds.</Text>
      <TextField label="Artist" autoCapitalize="words" maxLength={MAX_TITLE} {...field("artist")} />
      <TextField label="Title" autoCapitalize="words" maxLength={MAX_TITLE} {...field("title")} />
      <TextField label="Label" autoCapitalize="words" maxLength={MAX_LABEL} {...field("label")} />
      <TextField label="Catalog number" autoCapitalize="characters" autoCorrect={false} maxLength={MAX_CATALOG_NUMBER} {...field("catalogNumber")} />
      <TextField label="Year" inputMode="numeric" maxLength={4} {...field("year")} />
    </Screen>
  );
}
