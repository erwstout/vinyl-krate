import { color } from "@vinylkrate/ui";
import { Tabs } from "expo-router";
import { useSession } from "../../Session.tsx";
import { TabBar } from "../../TabBar.tsx";

export default function TabsLayout() {
  const { home } = useSession();
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.background } }}
      // The first tab is the login until there is one.
      tabBar={(props) => (home ? <TabBar {...props} /> : null)}
    >
      <Tabs.Screen name="index" />
      <Tabs.Protected guard={home !== null}>
        <Tabs.Screen name="artists" />
        <Tabs.Screen name="wantlist" />
      </Tabs.Protected>
    </Tabs>
  );
}
