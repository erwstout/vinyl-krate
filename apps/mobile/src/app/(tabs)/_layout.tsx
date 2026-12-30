import { color } from "@vinylkrate/ui";
import { Tabs } from "expo-router";
import { usePreloadTabs } from "../../queries.ts";
import { useSession } from "../../Session.tsx";
import { TabBar } from "../../TabBar.tsx";
import { TabHeader } from "../../TabHeader.tsx";

export default function TabsLayout() {
  const { home } = useSession();
  return (
    <>
      {home && <PreloadTabs />}
      {home && <TabHeader />}
      <Tabs
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.background }, animation: "shift" }}
        // The first tab is the login until there is one.
        tabBar={(props) => (home ? <TabBar {...props} /> : null)}
      >
        <Tabs.Screen name="index" />
        <Tabs.Protected guard={home !== null}>
          <Tabs.Screen name="artists" />
          <Tabs.Screen name="wantlist" />
        </Tabs.Protected>
      </Tabs>
    </>
  );
}

/** On its own, so the tabs aren't drawn again for what it loads. */
function PreloadTabs() {
  usePreloadTabs();
  return null;
}
