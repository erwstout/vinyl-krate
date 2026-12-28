import type { AddRecord } from "@vinylkrate/shared";
import { createContext, type ReactNode, useContext, useMemo, useState } from "react";
import type { Checked } from "./ownership.ts";

/** A release on its way into the collection, with what to show of it. */
export interface Chosen {
  release: AddRecord["release"];
  title: string;
  artist: string;
  /** "1974, FTH-1021". */
  facts: string;
  cover: string | null;
}

interface Checking {
  /** What the result screen is about. */
  checked: Checked | null;
  setChecked: (checked: Checked) => void;
  /** What the "Your copy" screen adds. */
  chosen: Chosen | null;
  setChosen: (chosen: Chosen) => void;
}

const CheckingContext = createContext<Checking | null>(null);

/** Carries what was found from one screen of "Add or check" to the next: too much for an address. */
export function CheckingProvider({ children }: { children: ReactNode }) {
  const [checked, setChecked] = useState<Checked | null>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const value = useMemo(() => ({ checked, setChecked, chosen, setChosen }), [checked, chosen]);
  return <CheckingContext value={value}>{children}</CheckingContext>;
}

export function useChecking(): Checking {
  const checking = useContext(CheckingContext);
  if (!checking) throw new Error("useChecking needs a CheckingProvider");
  return checking;
}
