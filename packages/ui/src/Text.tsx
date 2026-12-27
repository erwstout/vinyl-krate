import { Text as NativeText, type TextProps as NativeTextProps, StyleSheet } from "react-native";
import { color, font } from "./tokens.ts";

export interface TextProps extends NativeTextProps {
  /** title: a screen's name. heading: a section's. label: above a field or in a row. */
  variant?: "title" | "heading" | "body" | "label" | "small";
  tone?: "normal" | "muted" | "danger" | "accent";
}

export function Text({ variant = "body", tone = "normal", style, ...props }: TextProps) {
  const isHeading = variant === "title" || variant === "heading";
  return <NativeText role={isHeading ? "heading" : undefined} {...props} style={[variants[variant], tones[tone], style]} />;
}

const variants = StyleSheet.create({
  title: { fontFamily: font.display, fontWeight: "800", fontSize: 34, lineHeight: 38, letterSpacing: -1 },
  heading: { fontFamily: font.display, fontWeight: "800", fontSize: 18, lineHeight: 24 },
  body: { fontFamily: font.body, fontWeight: "400", fontSize: 16, lineHeight: 23 },
  label: { fontFamily: font.body, fontWeight: "600", fontSize: 15, lineHeight: 21 },
  small: { fontFamily: font.body, fontWeight: "400", fontSize: 14, lineHeight: 20 },
});

const tones = StyleSheet.create({
  normal: { color: color.text },
  muted: { color: color.textMuted },
  danger: { color: color.danger },
  accent: { color: color.accent },
});
