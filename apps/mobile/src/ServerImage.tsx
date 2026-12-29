import { errorMessage } from "@vinylkrate/shared";
import { Image, type ImageContentPosition, type ImageStyle } from "expo-image";
import { useCallback, useEffect, useRef, useState } from "react";
import type { StyleProp } from "react-native";
import type { HomeAssistant, ImageRequest } from "./homeAssistant/HomeAssistant.ts";

interface ServerImageProps {
  home: HomeAssistant;
  /** The image's path on VinylKrate's server. */
  path: string;
  alt: string;
  style?: StyleProp<ImageStyle>;
  /** What stays in view when the image has another shape than its box. */
  contentPosition?: ImageContentPosition;
  onLoad?: () => void;
  /** Once it has failed with a new session too. */
  onError?: (message: string) => void;
}

/**
 * An image from VinylKrate's server. Images load outside `home.fetch`, so this
 * gives them the session and gets a new one when loading fails.
 */
export function ServerImage({ home, path, alt, style, contentPosition, onLoad, onError }: ServerImageProps) {
  const [request, setRequest] = useState<ImageRequest | null>(null);
  /** The loading of one path. Answers that come after it was replaced are dropped. */
  const attempt = useRef({ current: false, retried: false });
  const report = useRef(onError);
  report.current = onError;

  const load = useCallback(
    (failed?: ImageRequest) => {
      const mine = attempt.current;
      home.image(path, failed).then(
        (next) => mine.current && setRequest(next),
        (err: unknown) => mine.current && report.current?.(errorMessage(err)),
      );
    },
    [home, path],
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
    attempt.current.retried = true;
    load(request);
  };

  return <Image source={request} alt={alt} style={style} contentPosition={contentPosition} onLoad={onLoad} onError={({ error }) => retry(error)} />;
}
