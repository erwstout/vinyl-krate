import { Linking } from "react-native";

/** Opens a web page in the browser. Without one nothing happens. */
export function openLink(address: string): void {
  Linking.openURL(address).catch(() => undefined);
}
