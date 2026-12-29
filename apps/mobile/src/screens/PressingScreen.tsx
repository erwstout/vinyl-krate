import type { Album, Pressing } from "@vinylkrate/shared";
import { Button, Text } from "@vinylkrate/ui";
import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import { useChecking } from "../Checking.tsx";
import { choosePressing } from "../choosePressing.ts";
import { PressingList } from "../PressingList.tsx";
import { Screen } from "../Screen.tsx";

export function PressingScreen() {
  const { checked } = useChecking();
  if (!checked || !("album" in checked)) return <Redirect href="/" />;
  return <PickPressing album={checked.album} scanned={checked.scanned} />;
}

function PickPressing({ album, scanned }: { album: Album; scanned: boolean }) {
  const router = useRouter();
  const { setChosen } = useChecking();
  // A scan already found all with its barcode. A search only found some.
  const [all, setAll] = useState(!scanned);
  const [picked, setPicked] = useState<Pressing | undefined>(album.pressings[0]);

  const add = () => {
    if (!picked) return;
    setChosen(choosePressing(picked));
    router.push("/copy");
  };
  return (
    <Screen title={"Which pressing\nis it?"} footer={<Button label="Add this pressing" onPress={add} />}>
      <Text tone="muted">Compare the catalog number on the spine or the label.</Text>
      <PressingList album={album} all={all} picked={picked} onPick={setPicked} />
      {!all && album.albumId ? (
        <Button label="None of these" variant="quiet" onPress={() => setAll(true)} />
      ) : (
        <Button label="None of these: add by hand" variant="quiet" onPress={() => router.push("/by-hand")} />
      )}
    </Screen>
  );
}
