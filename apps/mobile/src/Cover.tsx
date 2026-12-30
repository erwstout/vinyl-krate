import { color, font } from "@vinylkrate/ui";
import { Image, type ImageStyle } from "expo-image";
import { useState } from "react";
import { type StyleProp, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { onServer, useFailedPictures } from "./failedPictures.ts";
import { ServerImage } from "./ServerImage.tsx";
import { useConnection } from "./Session.tsx";

export interface CoverProps {
  /** A path on VinylKrate's server, or an address at a source. Null: none. */
  source: string | null;
  /** A smaller one on the server, to show while that loads. */
  preview?: string | null;
  title: string;
  artist: string;
  /** Width and height. */
  size: number;
  /** Leaves the title and artist off the paper sleeve. */
  plain?: boolean;
  style?: StyleProp<ViewStyle & ImageStyle>;
}

/** A record's front cover, or a plain paper sleeve when there is none or it can't load. */
export function Cover({ source, preview, title, artist, size, plain, style }: CoverProps) {
  const { home } = useConnection();
  const { hasFailed, fail } = useFailedPictures();
  // It got its picture while on screen: that fades in over the sleeve, instead of a gap.
  const [hadNone] = useState(source === null);
  const alt = `${title} by ${artist}, front cover`;
  const box = [{ width: size, height: size, backgroundColor: color.surface }, style];
  if (source === null || hasFailed(source)) return <Sleeve title={title} artist={artist} size={size} plain={plain} style={style} />;
  const picture = {
    alt,
    style: hadNone ? StyleSheet.absoluteFill : box,
    transition: hadNone ? FADE_IN : undefined,
    onError: () => fail(source),
  };
  const image = onServer(source) ? (
    <ServerImage home={home} path={source} preview={preview} {...picture} />
  ) : (
    // Not on the phone's disk: Discogs' pictures may not be kept.
    <Image source={source} cachePolicy="memory" {...picture} />
  );
  if (!hadNone) return image;
  return (
    <View style={[{ width: size, height: size }, style]}>
      <View aria-hidden>
        <Sleeve title={title} artist={artist} size={size} plain={plain} />
      </View>
      {image}
    </View>
  );
}

/** For a picture that replaces something. Not when it was on screen a moment ago. */
export const FADE_IN = { duration: 200, skipOnCacheHit: "memory" } as const;

/** Makes circles as wide as a part of `size`: a record is a few of them. */
export const circleIn = (size: number) => (part: number, backgroundColor: string) => ({
  width: size * part,
  height: size * part,
  borderRadius: size,
  backgroundColor,
});

/** The paper and the label showing through its hole. */
const papers = [
  { paper: "#C9A06A", label: "#7A2E1D" },
  { paper: "#B8674A", label: "#F0DFB8" },
  { paper: "#7F9AA8", label: "#1D3346" },
  { paper: "#A8A78A", label: "#C2502E" },
] as const;

/** Always the same paper for the same record. */
const paperFor = (title: string) => papers[[...title].reduce((sum, letter) => sum + letter.codePointAt(0)!, 0) % papers.length]!;

function Sleeve({ title, artist, size, plain = false, style }: Omit<CoverProps, "source">) {
  const { paper, label } = paperFor(title);
  const circle = circleIn(size);
  // On a small one only the hole is readable.
  const written = size >= 90 && !plain;
  const text = { fontSize: Math.max(9, size * 0.095), lineHeight: Math.max(11, size * 0.115) };
  return (
    <View
      role="img"
      aria-label={`${title} by ${artist}, no cover`}
      style={[styles.sleeve, { width: size, height: size, backgroundColor: paper, padding: size * 0.06 }, style]}
    >
      {written && (
        <Text numberOfLines={2} style={[styles.sleeveText, styles.sleeveTitle, text]}>
          {title}
        </Text>
      )}
      <View style={styles.hole}>
        <View style={[styles.center, circle(0.5, "#1A1B20")]}>
          <View style={[styles.center, circle(0.4, label)]}>
            <View style={circle(0.04, color.background)} />
          </View>
        </View>
      </View>
      {written && (
        <Text numberOfLines={1} style={[styles.sleeveText, text]}>
          {artist}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sleeve: { overflow: "hidden", justifyContent: "space-between" },
  sleeveText: { color: "#16120D", fontFamily: font.body, fontWeight: "600" },
  sleeveTitle: { fontWeight: "800", fontFamily: font.display },
  hole: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  center: { alignItems: "center", justifyContent: "center" },
});
