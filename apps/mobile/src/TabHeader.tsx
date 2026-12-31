import { color, Icon, IconButton, space, Text } from "@vinylkrate/ui";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import wordmark from "../assets/wordmark-on-dark.png";

/** Above all tabs, so it stays where it is while they change under it. */
export function TabHeader() {
  const router = useRouter();
  const { top } = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: top }]}>
      <Image source={wordmark} style={styles.wordmark} contentFit="contain" alt="VinylKrate" />
      <View style={styles.buttons}>
        <IconButton icon="search" label="Search" onPress={() => router.push({ pathname: "/search", params: { from: "collection" } })} />
        <IconButton icon="settings" label="Settings" onPress={() => router.push("/settings")} />
      </View>
    </View>
  );
}

export interface TabTitleProps {
  title: string;
  /** Under the title: how the list is sorted. */
  order: string;
  /** Changes that. Without it the order can't change. */
  onOrder?: () => void;
  /** In place of the order: something to do with the list. */
  action?: { label: string; onPress: () => void };
  /** Beside the title. */
  children?: ReactNode;
  /** What went wrong loading the list again. It stays on screen. */
  error?: Error | null;
}

/** The top of a tab. As high on each, also while it loads, so nothing under it moves. */
export function TabTitle({ title, order, onOrder, action, children, error }: TabTitleProps) {
  const text = (
    <Text variant="small" tone="muted">
      {order}
    </Text>
  );
  return (
    <View style={styles.top}>
      <View style={styles.row}>
        <View style={styles.text}>
          <Text variant="title" style={styles.title}>
            {title}
          </Text>
          {action ? (
            <Pressable role="button" onPress={action.onPress} hitSlop={10} style={styles.order}>
              <Text variant="small" style={styles.action}>
                {action.label}
              </Text>
            </Pressable>
          ) : onOrder ? (
            <Pressable role="button" aria-label={`Sorting: ${order}`} onPress={onOrder} hitSlop={10} style={styles.order}>
              {text}
              <Icon name="down" size={15} color={color.textMuted} />
            </Pressable>
          ) : (
            <View style={styles.order}>{text}</View>
          )}
        </View>
        {children}
      </View>
      {error && (
        <Text variant="small" tone="danger" role="alert">
          {error.message}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: space.m },
  wordmark: { width: 162, height: 15 },
  buttons: { flexDirection: "row", marginRight: -10 },
  top: { paddingHorizontal: 16, paddingBottom: space.m, gap: space.m },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  text: { flex: 1 },
  title: { fontSize: 30, lineHeight: 34 },
  action: { color: color.accent, fontWeight: "600" },
  order: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 30, alignSelf: "flex-start" },
});
