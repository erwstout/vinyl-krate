import type { Album, Pressing } from "@vinylkrate/shared";
import { Button, color, Icon, radius, Text } from "@vinylkrate/ui";
import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { useChecking } from "../Checking.tsx";
import { Cover } from "../Cover.tsx";
import { choosePressing } from "../choosePressing.ts";
import { known, labelAndNumber } from "../format.ts";
import { useAlbumPressings } from "../queries.ts";
import { Screen } from "../Screen.tsx";

export function PressingScreen() {
  const { checked } = useChecking();
  if (!checked || !("album" in checked)) return <Redirect href="/" />;
  return <PickPressing album={checked.album} scanned={checked.scanned} />;
}

function PickPressing({ album, scanned }: { album: Album; scanned: boolean }) {
  const router = useRouter();
  const { setChosen } = useChecking();
  // A scan already found all with its barcode. A search only found some.
  const [all, setAll] = useState(!scanned);
  const more = useAlbumPressings(album, all);
  const found = new Set(album.pressings.map(({ sourceId }) => sourceId));
  const pressings = all ? [...album.pressings, ...(more.data ?? []).filter(({ sourceId }) => !found.has(sourceId))] : album.pressings;
  const [picked, setPicked] = useState<Pressing | undefined>(album.pressings[0]);

  const add = () => {
    if (!picked) return;
    setChosen(choosePressing(picked));
    router.push("/copy");
  };
  return (
    <Screen title={"Which pressing\nis it?"} footer={<Button label="Add this pressing" onPress={add} />}>
      <Text tone="muted">Compare the catalog number on the spine or the label.</Text>
      <View style={styles.list} role="radiogroup">
        {pressings.map((pressing) => (
          <Row key={pressing.sourceId} pressing={pressing} picked={pressing.sourceId === picked?.sourceId} onPress={() => setPicked(pressing)} />
        ))}
      </View>
      {more.isFetching && <ActivityIndicator color={color.accent} aria-label="Loading more pressings" />}
      {more.error && <Text tone="muted">{`Couldn’t load the other pressings. ${more.error.message}`}</Text>}
      {!all && album.albumId ? (
        <Button label="None of these" variant="quiet" onPress={() => setAll(true)} />
      ) : (
        <Button label="None of these: add by hand" variant="quiet" onPress={() => router.push("/by-hand")} />
      )}
    </Screen>
  );
}

function Row({ pressing, picked, onPress }: { pressing: Pressing; picked: boolean; onPress: () => void }) {
  const { title, artist, year, country, format, thumb } = pressing;
  const ink = picked && styles.pickedInk;
  return (
    <Pressable role="radio" aria-checked={picked} onPress={onPress} style={[styles.row, picked && styles.picked]}>
      <Cover source={thumb} title={title} artist={artist} size={92} />
      <View style={styles.text}>
        <Text variant="heading" style={ink}>
          {known(year, country) || "Unknown year"}
        </Text>
        <Text variant="label" style={ink}>
          {labelAndNumber(pressing) || "No catalog number"}
        </Text>
        {format && (
          <Text variant="small" style={ink} numberOfLines={2}>
            {format}
          </Text>
        )}
      </View>
      {picked && <Icon name="check" color={color.onPaper} strokeWidth={2.6} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 16, padding: 12, borderRadius: radius.card, backgroundColor: color.card },
  picked: { backgroundColor: color.paper },
  pickedInk: { color: color.onPaper },
  text: { flex: 1 },
});
