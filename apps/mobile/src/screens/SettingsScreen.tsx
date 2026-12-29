import { errorMessage } from "@vinylkrate/shared";
import { Button, color, Icon, space, Text } from "@vinylkrate/ui";
import { type Href, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { useDiscogs } from "../queries.ts";
import { Screen } from "../Screen.tsx";
import { useConnection, useSession } from "../Session.tsx";

export function SettingsScreen() {
  const { home } = useConnection();
  const { logOut } = useSession();
  const { data: discogs, error } = useDiscogs();
  const leave = () =>
    logOut().then(
      (ended) => {
        if (!ended)
          Alert.alert(
            "Logged out on this phone only",
            "Home Assistant couldn’t be reached. To end the login there too, open your profile in Home Assistant, then Security, and delete VinylKrate’s refresh token.",
          );
      },
      (err: unknown) => Alert.alert("Couldn’t log out", errorMessage(err)),
    );
  const confirm = () =>
    Alert.alert("Log out?", "Your collection stays on your server.", [
      { text: "Cancel", style: "cancel" },
      { text: "Log out", onPress: () => void leave() },
    ]);
  return (
    <Screen title="Settings">
      <Group name="Home Assistant">
        <Row name="Connection" value={new URL(home.login.address).host} to="/connection" />
      </Group>
      <Group name="Looking up records">
        <Row name="Discogs" value={discogs ? (discogs.username ?? "No token yet") : error ? "Can’t check" : ""} to="/discogs" />
        <Text variant="small" tone="muted">
          MusicBrainz stands in when Discogs can’t help. Covers come from the Cover Art Archive.
        </Text>
      </Group>
      <Group name="Your data">
        <Row name="Import from Discogs" to="/import" />
      </Group>
      <Button label="Log out" variant="quiet" onPress={confirm} />
    </Screen>
  );
}

function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text variant="heading">{name}</Text>
      {children}
    </View>
  );
}

function Row({ name, value = "", to }: { name: string; value?: string; to: Href }) {
  const router = useRouter();
  return (
    <Pressable role="link" onPress={() => router.push(to)} style={styles.row}>
      <Text variant="label">{name}</Text>
      <Text variant="small" tone="muted" numberOfLines={1} style={styles.value}>
        {value}
      </Text>
      <Icon name="forward" size={15} color={color.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.xs },
  row: { flexDirection: "row", alignItems: "center", gap: space.s, minHeight: 52, borderBottomWidth: 1, borderBottomColor: color.line },
  value: { flex: 1, textAlign: "right" },
});
