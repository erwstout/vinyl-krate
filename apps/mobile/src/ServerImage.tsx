import { errorMessage } from "@vinylkrate/shared";
import { Image, type ImageContentPosition, type ImageProps, type ImageStyle } from "expo-image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StyleProp } from "react-native";
import type { HomeAssistant, ImageRequest } from "./homeAssistant/HomeAssistant.ts";

interface ServerImageProps {
  home: HomeAssistant;
  /** The image's path on VinylKrate's server. */
  path: string;
  /** The path of a smaller one that is likely on the phone already, to show until this one is in. */
  preview?: string | null;
  alt: string;
  style?: StyleProp<ImageStyle>;
  /** What stays in view when the image has another shape than its box. */
  contentPosition?: ImageContentPosition;
  /** How it replaces what was there. */
  transition?: ImageProps["transition"];
  /** Really loads it, to find out whether that works: nothing the phone has already counts. */
  uncached?: boolean;
  onLoad?: () => void;
  /** Once it has failed with a new session too. */
  onError?: (message: string) => void;
}

/**
 * An image from VinylKrate's server. Images load outside `home.fetch`, so this
 * gives them the session and gets a new one when loading fails.
 */
export function ServerImage({ home, path, preview = null, alt, style, contentPosition, transition, uncached = false, onLoad, onError }: ServerImageProps) {
  const [request, setRequest] = useState(() => (uncached ? null : home.imageNow(path)));
  const placeholder = useMemo(() => (request && preview !== null && preview !== path ? home.imageNow(preview) : null), [home, request, preview, path]);
  /** The loading of one path. Answers that come after it was replaced are dropped. */
  const attempt = useRef({ current: false, retried: false });
  const report = useRef(onError);
  report.current = onError;

  const load = useCallback(
    (failed?: ImageRequest) => {
      const mine = attempt.current;
      const now = failed || uncached ? null : home.imageNow(path);
      // The same request again would draw every picture twice.
      if (now) return setRequest((last) => (last?.uri === now.uri && last.ingress === now.ingress ? last : now));
      home.image(path, failed).then(
        (next) => mine.current && setRequest(next),
        (err: unknown) => mine.current && report.current?.(errorMessage(err)),
      );
    },
    [home, path, uncached],
  );

  useEffect(() => {
    const mine = { current: true, retried: false };
    attempt.current = mine;
    load();
    return () => {
      mine.current = false;
    };
  }, [load]);

  const retry = (reason: string) => {
    if (attempt.current.retried || !request) return report.current?.(reason);
    // Without a session it only looked on the phone, which wasn't a real try.
    attempt.current.retried = request.ingress !== null;
    load(request);
  };

  return (
    <Image
      source={request}
      placeholder={placeholder}
      placeholderContentFit="cover"
      alt={alt}
      style={style}
      contentPosition={contentPosition}
      // From the disk alone, a picture that was just on screen is blank for a moment on the next one.
      cachePolicy={uncached ? "none" : "memory-disk"}
      transition={transition}
      onLoad={onLoad}
      onError={({ error }) => retry(error)}
    />
  );
}
