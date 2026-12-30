import { useQueryClient } from "@tanstack/react-query";
import { errorMessage, recordsWithBarcode } from "@vinylkrate/shared";
import { Button, color, Icon, IconButton, space, Text } from "@vinylkrate/ui";
import { type BarcodeType, CameraView, useCameraPermissions } from "expo-camera";
import { useIsFocused, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Linking, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useChecking } from "../Checking.tsx";
import { lookupOptions, recordsOptions, useCurrentRecords } from "../queries.ts";
import { useBackToTabs } from "../Screen.tsx";
import { useConnection } from "../Session.tsx";

/** What record sleeves carry. */
const BARCODES: BarcodeType[] = ["ean13", "upc_a"];

/** "Add or check": the search field, and the camera for a barcode. */
export function AddScreen() {
  const router = useRouter();
  const close = useBackToTabs();
  const [light, setLight] = useState(false);
  const scan = useScan();

  return (
    <View style={styles.screen}>
      <Camera light={light} onBarcode={scan.state === "looking" || scan.state === "failed" ? undefined : scan.lookUp} />
      <SafeAreaView style={styles.over}>
        <View style={styles.header}>
          <IconButton icon="close" label="Close" onPress={close} style={styles.round} />
          <Text variant="title" style={styles.title}>
            Add or check
          </Text>
          <IconButton
            icon="light"
            label="Light"
            pressed={light}
            color={light ? color.accent : color.text}
            onPress={() => setLight(!light)}
            style={styles.round}
          />
        </View>
        <Pressable role="link" onPress={() => router.push("/search")} style={styles.search}>
          <Icon name="search" color={color.onPaper} strokeWidth={2.2} />
          <Text variant="label" style={styles.searchText}>
            Artist, title or catalog number
          </Text>
        </Pressable>
        <View style={styles.middle}>
          {scan.state === "ready" && (
            <>
              <Text variant="label">Or point the camera at the barcode</Text>
              <View style={styles.frame} />
            </>
          )}
          {scan.state === "looking" && (
            <View style={styles.panel}>
              <ActivityIndicator size="large" color={color.accent} />
              <Text variant="label">Looking up {scan.barcode}</Text>
            </View>
          )}
          {scan.state === "failed" && (
            <View style={styles.panel}>
              <Text style={styles.centered} role="alert">
                {scan.problem}
              </Text>
              <Button label="Scan again" icon="barcode" onPress={scan.reset} />
              {scan.nothingFound && <Button label="Search instead" icon="search" variant="secondary" onPress={() => router.push("/search")} />}
            </View>
          )}
        </View>
        <Button label="Add by hand" icon="plus" variant="secondary" onPress={() => router.push("/by-hand")} style={styles.byHand} />
      </SafeAreaView>
    </View>
  );
}

type Scan = { state: "ready" } | { state: "looking"; barcode: string } | { state: "failed"; problem: string; nothingFound: boolean };

/** Looks a scanned barcode up: in the collection first, which is instant. */
function useScan() {
  const router = useRouter();
  const queries = useQueryClient();
  const { api } = useConnection();
  const { data: records } = useCurrentRecords();
  const { setChecked } = useChecking();
  const focused = useIsFocused();
  const [scan, setScan] = useState<Scan>({ state: "ready" });
  /** The camera reports a barcode many times a second, faster than the state changes. */
  const busy = useRef(false);
  /** Counts up when this screen is left or starts over: an answer that comes later is dropped. */
  const round = useRef(0);

  const reset = () => {
    round.current++;
    busy.current = false;
    setScan({ state: "ready" });
  };
  // Ready for the next barcode when coming back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only touches refs and state.
  useEffect(() => reset, [focused]);

  const lookUp = async (barcode: string) => {
    if (busy.current || !focused) return;
    busy.current = true;
    const mine = round.current;
    if (!records) setScan({ state: "looking", barcode });
    try {
      // Never "nothing found" before it knows the collection.
      const owned = recordsWithBarcode(records ?? (await queries.fetchQuery(recordsOptions(api))), barcode);
      if (mine !== round.current) return;
      if (owned.length > 0) {
        setChecked({ recordIds: owned.map(({ id }) => id) });
        return router.push("/result");
      }
      setScan({ state: "looking", barcode });
      const { albums, problem } = await queries.fetchQuery(lookupOptions(api, { barcode }));
      if (mine !== round.current) return;
      const [album, another] = albums;
      if (!album) {
        const nothing = `Nothing has the barcode ${barcode}. Many records are listed without theirs, so try a search.`;
        return setScan({ state: "failed", problem: problem ? `${nothing} ${problem}` : nothing, nothingFound: true });
      }
      // A barcode can be on two albums. Never pick one silently.
      if (another) return router.push({ pathname: "/search", params: { barcode } });
      setChecked({ album, scanned: true });
      router.push("/result");
    } catch (err) {
      if (mine === round.current) setScan({ state: "failed", problem: errorMessage(err), nothingFound: false });
    }
  };
  return { ...scan, lookUp, reset };
}

function Camera({ light, onBarcode }: { light: boolean; onBarcode?: (barcode: string) => void }) {
  const [permission, ask, check] = useCameraPermissions();
  const focused = useIsFocused();
  const canAsk = permission?.canAskAgain ?? false;
  const granted = permission?.granted ?? false;
  useEffect(() => {
    if (!granted && canAsk) void ask();
  }, [granted, canAsk, ask]);
  // Coming back from Android's settings, where it can have been allowed.
  useEffect(() => {
    if (granted) return;
    const listener = AppState.addEventListener("change", (state) => state === "active" && void check());
    return () => listener.remove();
  }, [granted, check]);

  if (!permission) return null;
  if (!granted) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.noCamera]}>
        <Text style={styles.centered}>VinylKrate needs the camera to scan barcodes.</Text>
        <Button label="Allow the camera" variant="quiet" onPress={() => (canAsk ? void ask() : void Linking.openSettings())} />
      </View>
    );
  }
  // Only while this screen is in front: the camera uses a lot of power.
  if (!focused) return null;
  return (
    <CameraView
      style={StyleSheet.absoluteFill}
      enableTorch={light}
      barcodeScannerSettings={{ barcodeTypes: BARCODES }}
      onBarcodeScanned={onBarcode && (({ data }) => onBarcode(data))}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.background },
  over: { flex: 1, padding: 16, gap: space.m, pointerEvents: "box-none" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 24, lineHeight: 28 },
  round: { backgroundColor: "rgba(13,14,18,.7)" },
  search: { flexDirection: "row", alignItems: "center", gap: space.m, height: 58, paddingHorizontal: 20, borderRadius: 29, backgroundColor: color.paper },
  searchText: { color: color.onPaper },
  middle: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.l, pointerEvents: "box-none" },
  frame: { width: "85%", height: 200, borderRadius: 16, borderWidth: 4, borderColor: color.accent },
  panel: { alignSelf: "stretch", gap: space.m, padding: space.l, borderRadius: 18, backgroundColor: color.card },
  centered: { textAlign: "center" },
  byHand: { alignSelf: "stretch" },
  noCamera: { alignItems: "center", justifyContent: "center", gap: space.m, padding: space.xl },
});
