/* Meridian design tokens — mirrors web/assets/css/base.css */
export const C = {
  bg: "#05060b",
  bg2: "#090b13",
  panel: "#0e111b",
  panel2: "#141826",
  panel3: "#1b2033",
  glass: "rgba(18,22,36,0.72)",
  line: "rgba(255,255,255,0.08)",
  line2: "rgba(255,255,255,0.14)",
  text: "#eef1f8",
  text2: "#a9b0c3",
  text3: "#6d758b",
  cyan: "#5de4ff",
  violet: "#9b8cff",
  pink: "#ff7ad9",
  lime: "#b6f36a",
  amber: "#ffc56b",
  rose: "#ff6b81",
  green: "#4ade80",
};

export const AURORA = ["#5de4ff", "#9b8cff", "#ff7ad9"] as const;

export const F = {
  display: "InterTight_600SemiBold",
  displayBold: "InterTight_700Bold",
  sans: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  serif: "InstrumentSerif_400Regular_Italic",
  mono: "JetBrainsMono_500Medium",
};

export type Tone = "cyan" | "violet" | "pink" | "lime" | "amber" | "rose" | "green" | "plain";

export const toneColor = (t: Tone) => (t === "plain" ? C.text2 : C[t]);

export const roleTone = (r?: string): Tone =>
  r === "teacher" ? "violet" : r === "admin" ? "amber" : r === "student" ? "pink" : "cyan";

export const scoreColor = (p: number | null | undefined) =>
  p == null ? C.text2 : p >= 85 ? C.green : p >= 70 ? C.amber : C.rose;
