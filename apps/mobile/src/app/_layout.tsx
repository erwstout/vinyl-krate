import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { color } from "@vinylkrate/ui";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { SessionProvider, useSession } from "../Session.tsx";

SplashScreen.preventAutoHideAsync();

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
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.background }, animation: "fade" }} />;
}
