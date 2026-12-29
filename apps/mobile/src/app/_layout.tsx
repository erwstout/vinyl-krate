import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { color } from "@vinylkrate/ui";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { CheckingProvider } from "../Checking.tsx";
import { SessionProvider, useSession } from "../Session.tsx";

SplashScreen.preventAutoHideAsync();
// Coming back to the app loads what others in the household changed.
AppState.addEventListener("change", (state) => focusManager.setFocused(state === "active"));

/** The screens that need a login. Logging out closes them. */
const SCREENS = ["add", "search", "result", "pressing", "by-hand", "copy", "record/[id]", "artist", "want/[id]", "settings", "discogs", "import", "connection"];

export default function Layout() {
  const [queries] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <QueryClientProvider client={queries}>
      <SessionProvider>
        <StatusBar style="light" />
        <Screens />
      </SessionProvider>
    </QueryClientProvider>
  );
}

function Screens() {
  const { home } = useSession();
  const ready = home !== undefined;
  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);
  if (!ready) return null;
  return (
    <CheckingProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.background }, animation: "fade" }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="auth" />
        <Stack.Protected guard={home !== null}>
          {SCREENS.map((name) => (
            <Stack.Screen key={name} name={name} />
          ))}
        </Stack.Protected>
      </Stack>
    </CheckingProvider>
  );
}
