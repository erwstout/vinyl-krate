import { discogsTokenSchema } from "@vinylkrate/shared";
import { Button, Text, TextField } from "@vinylkrate/ui";
import { useRouter } from "expo-router";
import { openBrowserAsync } from "expo-web-browser";
import { useState } from "react";
import { useDiscogs, useSetDiscogsToken } from "../queries.ts";
import { Screen, Waiting } from "../Screen.tsx";

const TOKEN_PAGE = "https://www.discogs.com/settings/developers";

/** The owner's Discogs token. It is only kept on the server. */
export function DiscogsScreen() {
  const router = useRouter();
  const { data: discogs, error, refetch } = useDiscogs();
  const change = useSetDiscogsToken();
  const [token, setToken] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const save = () => {
    if (change.isPending) return;
    const parsed = discogsTokenSchema.safeParse({ token });
    if (!parsed.success) return setProblem(parsed.error.issues[0]?.message ?? null);
    change.mutate(parsed.data.token, { onSuccess: () => router.back() });
  };
  if (!discogs) return <Waiting error={error} onRetry={refetch} />;
  return (
    <Screen title="Discogs">
      <Text tone="muted">
        {discogs.username === null
          ? "Discogs only answers with a personal token, which is free. Make one on its site with “Generate new token”, then paste it here."
          : `Searches use the token of ${discogs.username}. Paste another one to replace it.`}
      </Text>
      <Button label="Open Discogs" variant="secondary" onPress={() => void openBrowserAsync(TOKEN_PAGE)} />
      <TextField
        label="Personal access token"
        value={token}
        onChangeText={(text) => {
          setToken(text);
          setProblem(null);
        }}
        error={problem ?? change.error?.message}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        onSubmitEditing={save}
      />
      <Button label="Save" busy={change.isPending} onPress={save} />
      {discogs.username !== null && <Button label="Remove the token" variant="quiet" disabled={change.isPending} onPress={() => change.mutate(null)} />}
      <Text variant="small" tone="muted">
        The token stays on your server. VinylKrate only reads from Discogs and never changes anything there.
      </Text>
    </Screen>
  );
}
