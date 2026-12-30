import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Button, color, space, Text } from "@vinylkrate/ui";
import { type ErrorBoundaryProps, Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { CheckingProvider } from "../Checking.tsx";
import { SessionProvider, useSession } from "../Session.tsx";

SplashScreen.preventAutoHideAsync();
// Coming back to the app loads what others in the household changed, unless it was loaded a moment ago.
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

/** In place of everything when a screen can't be drawn, which would otherwise close the app. Outside the providers, so it can't use the session. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  // The mistake can be in the first screen.
  useEffect(() => SplashScreen.hide(), []);
  return (
    <View style={styles.error}>
      <StatusBar style="light" />
      <Text variant="title">Something went wrong</Text>
      <Text tone="muted">Your records are safe on your server. If this keeps happening, close the app and open it again.</Text>
      <Text variant="small" tone="danger" role="alert">
        {error.message}
      </Text>
      <Button label="Try again" onPress={() => void retry()} />
    </View>
  );
}

const styles = StyleSheet.create({
  error: { flex: 1, justifyContent: "center", gap: space.l, padding: space.xl, backgroundColor: color.background },
});

function Screens() {
  const { home } = useSession();
  const ready = home !== undefined;
  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);
  if (!ready) return null;
  return (
    <CheckingProvider>
      {/* Slides, so going back moves the way the thumb did. The default on Android fades as well. */}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.background }, animation: "ios_from_right" }}>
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
