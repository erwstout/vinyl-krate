import { color } from "@vinylkrate/ui";
import { useState } from "react";
import { RefreshControl } from "react-native";

/** For a list that loads again when pulled down. Only a pull shows the spinner, not loading by itself. */
export function usePullRefresh(refetch: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  const pull = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };
  return <RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={color.accent} colors={[color.accent]} />;
}
