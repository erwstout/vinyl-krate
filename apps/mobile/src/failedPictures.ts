import { useEffect, useState } from "react";
import { SECOND } from "./time.ts";

const RETRY_AFTER = 30 * SECOND;

/** Whether a picture is on VinylKrate's server. If not, it is at a source. */
export const onServer = (picture: string): boolean => picture.startsWith("/");

/**
 * Remembers which pictures couldn't load, to show something else instead. One
 * on the server is there, so a failure is the connection's and it gets another
 * chance after a while. A source may simply have none.
 */
export function useFailedPictures() {
  const [failed, setFailed] = useState<readonly string[]>([]);
  const retry = failed.some(onServer);
  useEffect(() => {
    if (!retry) return;
    const timer = setTimeout(() => setFailed((all) => all.filter((picture) => !onServer(picture))), RETRY_AFTER);
    return () => clearTimeout(timer);
  }, [retry]);
  return {
    hasFailed: (picture: string) => failed.includes(picture),
    fail: (picture: string) => setFailed((all) => [...all, picture]),
  };
}
