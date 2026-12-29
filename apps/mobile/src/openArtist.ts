import { useRouter } from "expo-router";

/** Opens the page of whoever goes by this name. */
export function useOpenArtist() {
  const router = useRouter();
  return (name: string) => router.push({ pathname: "/artist", params: { name } });
}
