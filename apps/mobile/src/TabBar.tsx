import { color, Icon, type IconName, Text } from "@vinylkrate/ui";
import { useRouter } from "expo-router";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { Pressable, StyleSheet, View } from "react-native";
import { type Edge, useSafeAreaInsets } from "react-native-safe-area-context";

const HEIGHT = 62;
const MARGIN = 14;

/** For a tab's SafeAreaView: the header is above it, and what scrolls goes on under the tab bar. */
export const TAB_EDGES: Edge[] = ["left", "right"];

/** How much the tab bar covers of the bottom of a screen, with some room above it. */
export const useTabBarSpace = (): number => useSafeAreaInsets().bottom + HEIGHT + 2 * MARGIN;

/** By route name. */
const tabs: Record<string, { label: string; icon: IconName }> = {
  index: { label: "Collection", icon: "crate" },
  artists: { label: "Artists", icon: "artist" },
  wantlist: { label: "Wantlist", icon: "bookmark" },
};

/** The tabs, with "Add or check" beside them. */
export function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const router = useRouter();
  return (
    <View style={[styles.bar, { bottom: insets.bottom + MARGIN }]}>
      <View style={styles.tabs} role="tablist">
        {state.routes.map((route, index) => {
          const tab = tabs[route.name];
          if (!tab) return null;
          const selected = index === state.index;
          const ink = selected ? color.accent : color.textMuted;
          const press = () => {
            const { defaultPrevented } = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!selected && !defaultPrevented) navigateToTab(route.key);
          };
          return (
            <Pressable key={route.key} role="tab" aria-label={tab.label} aria-selected={selected} onPress={press} style={styles.tab}>
              <Icon name={tab.icon} size={24} color={ink} />
              <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.label, { color: ink }]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable role="button" aria-label="Add or check" onPress={() => router.push("/add")} style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
        <Icon name="addOrCheck" size={25} strokeWidth={2} color={color.onAccent} />
        <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.label, styles.addLabel]}>
          Add or check
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: "absolute", left: MARGIN, right: MARGIN, flexDirection: "row", alignItems: "center", gap: 10 },
  tabs: {
    flex: 1,
    flexDirection: "row",
    paddingHorizontal: 4,
    borderRadius: HEIGHT / 2,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.card,
    boxShadow: "0 14px 34px rgba(0,0,0,.55)",
  },
  tab: { flex: 1, height: HEIGHT - 2, alignItems: "center", justifyContent: "center", gap: 3 },
  label: { fontSize: 11.5, lineHeight: 15, fontWeight: "600" },
  add: {
    height: HEIGHT,
    minWidth: 98,
    paddingHorizontal: 12,
    borderRadius: HEIGHT / 2,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    backgroundColor: color.accent,
    boxShadow: "0 14px 34px rgba(0,0,0,.55)",
  },
  addLabel: { color: color.onAccent },
  pressed: { opacity: 0.8 },
});
