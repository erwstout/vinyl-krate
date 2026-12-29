import type { ArtistPhoto as Photo, CollectionRecord } from "@vinylkrate/shared";
import { color } from "@vinylkrate/ui";
import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Defs, LinearGradient, Rect, Stop, Svg } from "react-native-svg";
import { Cover } from "./Cover.tsx";
import { ServerImage } from "./ServerImage.tsx";
import { useConnection } from "./Session.tsx";

/** Faces are mostly in the upper part of a photo. */
const FACE = { left: "50%", top: "32%" } as const;

export interface ArtistPhotoProps {
  name: string;
  /** Null: there is none on the server. */
  photo: Photo | null;
  /** Discogs' photo, to show when there is none on the server. */
  discogs?: string | null;
  /** Their records: one's cover stands in when there is no photo at all. */
  records: CollectionRecord[];
  width: number;
  height: number;
  /** Up to 1280 pixels wide in place of 500. */
  large?: boolean;
}

/** An artist's photo, or else the cover of one of their records. */
export function ArtistPhoto({ name, photo, discogs = null, records, width, height, large = false }: ArtistPhotoProps) {
  const { home } = useConnection();
  const [failed, setFailed] = useState<string[]>([]);
  const fail = (source: string) => () => setFailed((others) => [...others, source]);
  const stored = photo && (large ? photo.photo : photo.thumb);
  const box = { width, height, backgroundColor: color.surface };
  if (stored && !failed.includes(stored)) {
    return <ServerImage home={home} path={stored} alt={name} style={box} contentPosition={FACE} onError={fail(stored)} />;
  }
  if (discogs && !failed.includes(discogs)) {
    // Not on the phone's disk: Discogs' pictures may not be kept.
    return <Image source={discogs} alt={name} style={box} contentPosition={FACE} cachePolicy="memory" onError={fail(discogs)} />;
  }
  const record = records.find(({ thumb }) => thumb) ?? records[0];
  if (!record) return <View style={box} />;
  return (
    <View style={[box, styles.cover]}>
      <Cover source={large ? record.cover : record.thumb} title={record.title} artist={record.artist} size={Math.max(width, height)} plain />
    </View>
  );
}

/** Darkens the lower part of what it is on, so text on it can be read. */
export function Fade({ height, to, opacity = 1 }: { height: number; to: string; opacity?: number }) {
  const id = `fade-${to.slice(1)}`;
  return (
    <Svg width="100%" height={height} style={styles.fade} aria-hidden>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={to} stopOpacity={0} />
          <Stop offset="1" stopColor={to} stopOpacity={opacity} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  cover: { overflow: "hidden", alignItems: "center", justifyContent: "center" },
  fade: { position: "absolute", left: 0, right: 0, bottom: 0 },
});
