import { useQuery } from "@tanstack/react-query";
import { errorMessage } from "@vinylkrate/shared";
import { Button, color, radius, space, Text } from "@vinylkrate/ui";
import { useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Api } from "../api.ts";
import { connectionChecks } from "../checks.ts";
import type { HomeAssistant } from "../homeAssistant/HomeAssistant.ts";
import { ServerImage } from "../ServerImage.tsx";
import { useSession } from "../Session.tsx";

type Result = { state: "running" } | { state: "ok"; detail: string } | { state: "failed"; detail: string };

/**
 * Shows whether everything the app needs gets through Home Assistant. The
 * collection takes this screen's place once there is one.
 */
export function ConnectionScreen({ home, api }: { home: HomeAssistant; api: Api }) {
  const { logOut } = useSession();
  const checks = useMemo(() => connectionChecks(home, api), [home, api]);
  /** Counts up to run everything again. */
  const [round, setRound] = useState(1);
  const [cover, setCover] = useState<Result>({ state: "running" });

  // One after another: the last check breaks the session on purpose.
  const all = useQuery({
    queryKey: ["connection-checks", round],
    gcTime: 0,
    queryFn: async () => {
      const results: Result[] = [];
      for (const check of checks) {
        const started = Date.now();
        results.push(
          await check.run().then(
            (detail): Result => ({ state: "ok", detail: `${detail} (${Date.now() - started} ms)` }),
            (err: unknown): Result => ({ state: "failed", detail: errorMessage(err) }),
          ),
        );
      }
      return results;
    },
  });

  const results = [...checks.map((check, i) => ({ label: check.label, result: all.data?.[i] ?? RUNNING })), { label: "Show a cover", result: cover }];
  const failed = results.some(({ result }) => result.state === "failed");
  const running = results.some(({ result }) => result.state === "running");

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.intro}>
          <Text variant="title">{running ? "Checking the connection" : failed ? "Something didn’t get through" : "Connected"}</Text>
          <Text tone="muted">{home.login.address}</Text>
        </View>
        <ServerImage
          key={round}
          home={home}
          path="/api/connection/cover"
          alt="Test cover"
          style={styles.cover}
          onLoad={() => setCover({ state: "ok", detail: "Loaded" })}
          onError={(detail) => setCover({ state: "failed", detail })}
        />
        <View>
          {results.map(({ label, result }) => (
            <Row key={label} label={label} result={result} />
          ))}
        </View>
        <Button
          label="Check again"
          busy={running}
          onPress={() => {
            setCover(RUNNING);
            setRound((n) => n + 1);
          }}
        />
        <Button label="Log out" variant="quiet" onPress={logOut} />
      </ScrollView>
    </SafeAreaView>
  );
}

const RUNNING: Result = { state: "running" };

function Row({ label, result }: { label: string; result: Result }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text variant="label">{label}</Text>
        {result.state === "running" ? null : (
          <Text variant="small" tone={result.state === "ok" ? "muted" : "danger"}>
            {result.detail}
          </Text>
        )}
      </View>
      {result.state === "running" ? (
        <ActivityIndicator color={color.textMuted} />
      ) : (
        <Text variant="label" tone={result.state === "ok" ? "accent" : "danger"}>
          {result.state === "ok" ? "OK" : "Failed"}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: space.l, padding: space.l },
  intro: { gap: space.xs },
  cover: { width: 160, height: 160, borderRadius: radius.field, backgroundColor: color.surface },
  row: { flexDirection: "row", alignItems: "center", gap: space.m, minHeight: 60, borderBottomWidth: 1, borderBottomColor: color.line },
  rowText: { flex: 1 },
});
