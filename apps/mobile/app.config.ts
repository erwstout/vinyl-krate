import type { ExpoConfig } from "expo/config";

const fonts = "node_modules/@expo-google-fonts";

const config: ExpoConfig = {
  name: "VinylKrate",
  slug: "vinylkrate",
  // Settings shows this and the build number. CI passes both.
  version: process.env.VINYLKRATE_VERSION || "0.0.0",
  scheme: "vinylkrate",
  platforms: ["android"],
  orientation: "portrait",
  userInterfaceStyle: "dark",
  backgroundColor: "#0D0E12",
  icon: "./assets/icon.png",
  android: {
    package: "io.github.erwstout.vinylkrate",
    // Android only installs a build over one with a lower number, so CI counts up.
    versionCode: Number(process.env.VINYLKRATE_BUILD || 1),
    // A backup would put the Home Assistant login in the person's Google account.
    allowBackup: false,
    // Expo's template asks for these. The app never draws over others and keeps its files in its own folder.
    blockedPermissions: ["android.permission.SYSTEM_ALERT_WINDOW", "android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE"],
    adaptiveIcon: {
      backgroundColor: "#0D0E12",
      foregroundImage: "./assets/android-adaptive-foreground.png",
      monochromeImage: "./assets/android-monochrome.png",
    },
  },
  plugins: [
    "expo-router",
    // Only for scanning barcodes, so no microphone.
    ["expo-camera", { recordAudioAndroid: false }],
    // allowBackup is off, so there are no backup rules to set.
    ["expo-secure-store", { configureAndroidBackup: false }],
    ["expo-splash-screen", { backgroundColor: "#0D0E12", image: "./assets/symbol-on-dark.png", imageWidth: 120 }],
    [
      "expo-font",
      {
        android: {
          fonts: [
            {
              fontFamily: "Bricolage Grotesque",
              fontDefinitions: [{ path: `${fonts}/bricolage-grotesque/800ExtraBold/BricolageGrotesque_800ExtraBold.ttf`, weight: 800 }],
            },
            {
              fontFamily: "Inter",
              fontDefinitions: [
                { path: `${fonts}/inter/400Regular/Inter_400Regular.ttf`, weight: 400 },
                { path: `${fonts}/inter/600SemiBold/Inter_600SemiBold.ttf`, weight: 600 },
              ],
            },
          ],
        },
      },
    ],
  ],
  experiments: { typedRoutes: true },
};

export default config;
