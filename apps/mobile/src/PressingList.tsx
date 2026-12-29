import type { Album, Pressing } from "@vinylkrate/shared";
import { color, Icon, radius, Text } from "@vinylkrate/ui";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Cover } from "./Cover.tsx";
import { known, labelAndNumber } from "./format.ts";
import { useAlbumPressings } from "./queries.ts";

interface PressingListProps {
  album: Album;
  /** Also those the album doesn't have with it. */
  all: boolean;
  picked: Pressing | undefined;
  onPick: (pressing: Pressing) => void;
}

/** An album's pressings, to pick one. */
export function PressingList({ album, all, picked, onPick }: PressingListProps) {
  const more = useAlbumPressings(album, all);
  const found = new Set(album.pressings.map(({ sourceId }) => sourceId));
  const pressings = all ? [...album.pressings, ...(more.data ?? []).filter(({ sourceId }) => !found.has(sourceId))] : album.pressings;
  return (
    <>
      <View style={styles.list} role="radiogroup">
        {pressings.map((pressing) => (
          <Row key={pressing.sourceId} pressing={pressing} picked={pressing.sourceId === picked?.sourceId} onPress={() => onPick(pressing)} />
        ))}
      </View>
      {more.isFetching && <ActivityIndicator color={color.accent} aria-label="Loading more pressings" />}
      {more.error && <Text tone="muted">{`Couldn’t load the other pressings. ${more.error.message}`}</Text>}
    </>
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
