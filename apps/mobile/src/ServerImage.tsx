import { errorMessage } from "@vinylkrate/shared";
import { Image, type ImageStyle } from "expo-image";
import { useEffect, useRef, useState } from "react";
import type { StyleProp } from "react-native";
import type { HomeAssistant, ImageRequest } from "./homeAssistant/HomeAssistant.ts";

interface ServerImageProps {
  home: HomeAssistant;
  /** The image's path on VinylKrate's server. */
  path: string;
  alt: string;
  style?: StyleProp<ImageStyle>;
  onLoad?: () => void;
  /** Once it has failed with a new session too. */
  onError?: (message: string) => void;
}

/**
 * An image from VinylKrate's server. Images load outside `home.fetch`, so this
 * gives them the session and gets a new one when loading fails.
 */
export function ServerImage({ home, path, alt, style, onLoad, onError }: ServerImageProps) {
  const [request, setRequest] = useState<ImageRequest | null>(null);
  const retried = useRef(false);
  const report = useRef(onError);
  report.current = onError;

  useEffect(() => {
    let current = true;
    retried.current = false;
    home.image(path).then(
      (first) => current && setRequest(first),
      (err: unknown) => current && report.current?.(errorMessage(err)),
    );
    return () => {
      current = false;
    };
  }, [home, path]);

  const retry = (reason: string) => {
    if (retried.current || !request) return report.current?.(reason);
    retried.current = true;
    home.image(path, request).then(setRequest, (err: unknown) => report.current?.(errorMessage(err)));
  };

  return <Image source={request} alt={alt} style={style} onLoad={onLoad} onError={({ error }) => retry(error)} />;
}
