import { Button, space, Text } from "@vinylkrate/ui";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useTabBarSpace } from "./TabBar.tsx";

/** In place of a tab's list when there is nothing in it, with the way to change that. */
export function Empty({ title, text }: { title: string; text: string }) {
  const router = useRouter();
  const tabBar = useTabBarSpace();
  return (
    <View style={[styles.empty, { paddingBottom: tabBar }]}>
      <Text variant="title" style={styles.centered}>
        {title}
      </Text>
      <Text tone="muted" style={styles.centered}>
        {text}
      </Text>
      <Button label="Search for a record" icon="search" onPress={() => router.push("/search")} style={styles.search} />
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.m, padding: space.l },
  centered: { textAlign: "center" },
  search: { alignSelf: "stretch", marginTop: space.s },
});
