import { MAX_PAID_CENTS } from "@vinylkrate/shared";
import { Button, Text, type TextFieldProps } from "@vinylkrate/ui";
import { useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Cover } from "./Cover.tsx";
import { formatPrice, parsePrice } from "./format.ts";
import { Screen } from "./Screen.tsx";

export interface FormProps {
  /** The record it is about. */
  about: { title: string; artist: string; cover: string | null };
  heading: string;
  /** Under the heading. */
  lines: string[];
  saving: boolean;
  error: Error | null;
  onSave: () => void;
  children: ReactNode;
}

/** A screen to fill in something about a record, with Cancel and Save on top. */
export function Form({ about, heading, lines, saving, error, onSave, children }: FormProps) {
  const router = useRouter();
  return (
    <Screen
      header={
        <View style={styles.header}>
          <Button label="Cancel" variant="quiet" onPress={() => router.back()} style={styles.headerButton} />
          <Button label="Save" busy={saving} onPress={onSave} style={styles.headerButton} />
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
            {heading}
          </Text>
          {lines
            .filter((line) => line !== "")
            .map((line) => (
              <Text key={line} tone="muted">
                {line}
              </Text>
            ))}
        </View>
      </View>
      {children}
    </Screen>
  );
}

/** A price being typed. `read` gives it in hundredths, or shows what is wrong with it and gives undefined. */
export function usePrice(initial: number | null) {
  const [text, setText] = useState(formatPrice(initial));
  const [error, setError] = useState<string | null>(null);
  const field = {
    value: text,
    error,
    inputMode: "decimal",
    onChangeText: (typed: string) => {
      setText(typed);
      setError(null);
    },
  } satisfies Partial<TextFieldProps>;
  const read = (): number | null | undefined => {
    const cents = parsePrice(text);
    if (cents === undefined) setError("Only a number, such as 24.50");
    else if (cents !== null && cents > MAX_PAID_CENTS) setError("That is more than VinylKrate can keep");
    else return cents;
  };
  return { field, read };
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", justifyContent: "space-between" },
  headerButton: { minHeight: 44, minWidth: 88 },
  about: { flexDirection: "row", alignItems: "flex-end", gap: 16 },
  aboutText: { flex: 1 },
  title: { fontSize: 30, lineHeight: 34 },
});
