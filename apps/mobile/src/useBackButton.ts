import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { BackHandler } from "react-native";

/** Lets the phone's back button do something else than close the screen. Undefined: it closes it. Keep `onBack` the same between draws. */
export function useBackButton(onBack: (() => void) | undefined): void {
  useFocusEffect(
    useCallback(() => {
      if (!onBack) return;
      const listener = BackHandler.addEventListener("hardwareBackPress", () => {
        onBack();
        return true;
      });
      return () => listener.remove();
    }, [onBack]),
  );
}

/** For while something runs whose outcome the screen has to show. */
export const stay = () => {};
