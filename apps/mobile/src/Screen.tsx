import { Button, IconButton, space, Text } from "@vinylkrate/ui";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/** Closes every screen on top of the tabs. */
export function useBackToTabs() {
  const router = useRouter();
  return () => (router.canDismiss() ? router.dismissAll() : router.replace("/"));
}

export interface ScreenProps {
  title?: string;
  /** In place of the back button and the title. */
  header?: ReactNode;
  children: ReactNode;
  /** Stays at the bottom while the rest scrolls. */
  footer?: ReactNode;
}

/** A plain screen: a way back, a title, and content that scrolls and makes room for the keyboard. */
export function Screen({ title, header, children, footer }: ScreenProps) {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView behavior="padding" style={styles.screen}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {header ?? <IconButton icon="back" label="Back" onPress={() => router.back()} style={styles.back} />}
          {title && <Text variant="title">{title}</Text>}
          {children}
        </ScrollView>
        {footer && <View style={styles.footer}>{footer}</View>}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** A heading with what belongs under it. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="heading" style={styles.sectionTitle}>
        {title}
      </Text>
      {children}
    </View>
  );
}

/** In place of content that is loading or couldn't. */
export function Waiting({ error, onRetry }: { error?: Error | null; onRetry: () => void }) {
  return (
    <View style={styles.waiting}>
      {error ? (
        <>
          <Text style={styles.message} role="alert">
            {error.message}
          </Text>
          <Button label="Try again" variant="secondary" onPress={onRetry} />
        </>
      ) : (
        <ActivityIndicator size="large" aria-label="Loading" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: space.l, padding: 16, paddingBottom: space.xl },
  back: { marginLeft: -10 },
  footer: { padding: 16, paddingTop: space.s, gap: 10 },
  section: { gap: 12 },
  sectionTitle: { fontSize: 22, lineHeight: 27 },
  waiting: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: space.l, padding: space.xl },
  message: { textAlign: "center" },
});
