import { errorMessage } from "@vinylkrate/shared";
import { Button, color, space, Text } from "@vinylkrate/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useSession } from "../Session.tsx";

/** Home Assistant's login page ends here: vinylkrate://auth?code=…&state=… */
export default function Auth() {
  const { code, state } = useLocalSearchParams<{ code?: string; state?: string }>();
  const { finishLogin } = useSession();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  /** A code works once, and logging in changes the session, which runs the effect again. */
  const used = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (used.current === (code ?? "")) return;
    used.current = code ?? "";
    finishLogin({ code, state }).then(
      () => router.replace("/"),
      (err: unknown) => setError(errorMessage(err)),
    );
  }, [code, state, finishLogin, router]);

  return (
    <View style={styles.screen}>
      {error ? (
        <>
          <Text style={styles.centered} role="alert">
            {error}
          </Text>
          <Button label="Back" onPress={() => router.replace("/")} />
        </>
      ) : (
        <>
          <ActivityIndicator color={color.accent} size="large" />
          <Text tone="muted">Logging in…</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.l, padding: space.xl },
  centered: { textAlign: "center" },
});
