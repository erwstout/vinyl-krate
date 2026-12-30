import { errorMessage } from "@vinylkrate/shared";
import { Button, space, Text, TextField } from "@vinylkrate/ui";
import { Image } from "expo-image";
import { openBrowserAsync } from "expo-web-browser";
import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import wordmark from "../../assets/wordmark-on-dark.png";
import { parseAddress } from "../homeAssistant/address.ts";
import { startLogin } from "../homeAssistant/login.ts";
import { phone } from "../phone.ts";
import { useSession } from "../Session.tsx";

export function LoginScreen() {
  const { refusedAt } = useSession();
  const [address, setAddress] = useState(refusedAt ?? "");
  const [error, setError] = useState(refusedAt && "Home Assistant no longer accepts this login. Log in again.");
  const [busy, setBusy] = useState(false);

  const logIn = async () => {
    // The keyboard's button doesn't know. A second start would end the first.
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const page = await startLogin(phone, parseAddress(address));
      // In the app's own task, so the browser closes when Home Assistant opens vinylkrate://auth.
      await openBrowserAsync(page, { createTask: false });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView behavior="padding" style={styles.screen}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Image source={wordmark} style={styles.wordmark} contentFit="contain" alt="VinylKrate" />
          <View style={styles.intro}>
            <Text variant="title">Your records, on your own server</Text>
            <Text tone="muted">VinylKrate connects through Home Assistant, at home or in a record store.</Text>
          </View>
          <TextField
            label="Home Assistant address"
            placeholder="https://"
            value={address}
            onChangeText={setAddress}
            error={error}
            inputMode="url"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="url"
            enterKeyHint="go"
            onSubmitEditing={logIn}
          />
          <Button label="Log in with Home Assistant" onPress={logIn} busy={busy} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, justifyContent: "flex-end", gap: space.l, padding: space.l },
  wordmark: { width: 216, height: 20 },
  intro: { gap: space.m },
});
