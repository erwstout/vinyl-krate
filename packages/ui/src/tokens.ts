/** VinylKrate's look. The app is always dark, so covers stand out. */
export const color = {
  background: "#0D0E12",
  /** Panels and cards on the background. */
  card: "#17191F",
  /** Fields and buttons, on the background or a card. */
  surface: "#22252D",
  line: "#2E323C",
  text: "#F3F1EA",
  textMuted: "#A9ADB8",
  /** The logo's crate. Also means "you own this". */
  accent: "#FF6B3D",
  onAccent: "#0D0E12",
  /** Off-white panels, for what stands out: the search field, "not yours yet". */
  paper: "#F3F1EA",
  onPaper: "#0D0E12",
  onPaperMuted: "#53565F",
  danger: "#FF8F8F",
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 20, xl: 34 } as const;

export const radius = { field: 14, card: 18, button: 26 } as const;

/** Names given to the fonts in the app's config, which builds them into the app. */
export const font = { display: "Bricolage Grotesque", body: "Inter" } as const;
