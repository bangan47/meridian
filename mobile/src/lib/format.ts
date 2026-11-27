/* Dates & small formatters — ported from web/assets/js/common.js.
 * The server stores UTC; everyone sees their own local time. */

export function parse(s?: string | null): Date | null {
  if (!s) return null;
  if (s.length === 10) return new Date(s + "T12:00:00");
  return new Date(s.includes("T") ? s : s.replace(" ", "T") + "Z");
}

const fmt = (s: string | null | undefined, o: Intl.DateTimeFormatOptions) => {
  const d = parse(s);
  return d && !isNaN(+d) ? d.toLocaleString(undefined, o) : "—";
};
export const date = (s?: string | null) => fmt(s, { month: "short", day: "numeric", year: "numeric" });
export const day = (s?: string | null) => fmt(s, { weekday: "short", month: "short", day: "numeric" });
export const longDay = (s?: string | null) => fmt(s, { weekday: "long", month: "long", day: "numeric" });
export const time = (s?: string | null) => fmt(s, { hour: "numeric", minute: "2-digit" });
export const dateTime = (s?: string | null) =>
  fmt(s, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export const monthShort = (d: Date) => d.toLocaleString(undefined, { month: "short" });

export function ago(s?: string | null) {
  const d = parse(s);
  if (!d) return "never";
  const sec = (Date.now() - +d) / 1000;
  if (sec < 50) return "just now";
  if (sec < 3600) return Math.round(sec / 60) + "m ago";
  if (sec < 86400) return Math.round(sec / 3600) + "h ago";
  if (sec < 86400 * 6) return Math.round(sec / 86400) + "d ago";
  return date(s);
}

export const localDayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const tz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};

export const grade = (g: number) => (g === 0 ? "Kindergarten" : `Grade ${g}`);
export const gradeShort = (g: number) => (g === 0 ? "K" : String(g));
export const pct = (n?: number | null) => (n == null ? "—" : `${Math.round(n)}%`);
export const pctOf = (score?: number | null, max?: number | null) =>
  score == null || !max ? null : (100 * score) / max;
export const initials = (name?: string) =>
  String(name || "?")
    .replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/i, "")
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
export const firstName = (n?: string) => String(n || "").replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/i, "").split(" ")[0];
export const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

const TIME_TOKEN = /\[\[time:([0-9TZ:\-]+)\]\]/g;
/** Message bodies with [[time:ISO]] tokens rendered in the reader's local time. */
export const plain = (body?: string | null) => String(body || "").replace(TIME_TOKEN, (_, iso) => dateTime(iso));
/** Split a body into text / time / link pieces for rich rendering. */
export function richParts(body: string): { t: "text" | "time" | "link"; v: string }[] {
  const out: { t: "text" | "time" | "link"; v: string }[] = [];
  const re = /\[\[time:([0-9TZ:\-]+)\]\]|(https?:\/\/[^\s<]+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    if (m.index > last) out.push({ t: "text", v: body.slice(last, m.index) });
    if (m[1]) out.push({ t: "time", v: dateTime(m[1]) });
    else out.push({ t: "link", v: m[2] });
    last = m.index + m[0].length;
  }
  if (last < body.length) out.push({ t: "text", v: body.slice(last) });
  return out;
}

/* ── school-time helpers (atSchool / quiet hours from app.js) ── */
export type School = {
  id: number;
  name: string;
  country: string;
  city: string;
  timezone: string;
  language: string;
  motto: string;
  quiet_start: string;
  quiet_end: string;
  copy_guardians: number | boolean;
};

export function schoolNow(school?: School | null) {
  if (!school) return null;
  try {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: school.timezone,
    }).format(new Date());
  } catch {
    return null;
  }
}

export function inQuietHours(school?: School | null) {
  const t = schoolNow(school);
  if (!t || !school) return false;
  const { quiet_start: a, quiet_end: b } = school;
  return a <= b ? t >= a && t < b : t >= a || t < b;
}

/** When the reader isn't in the school's time zone, show school time too. */
export function atSchool(school: School | null | undefined, iso?: string | null) {
  if (!school || !iso || school.timezone === tz()) return "";
  try {
    return (
      parse(iso)!.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZone: school.timezone }) +
      " at school"
    );
  } catch {
    return "";
  }
}
export const when = (school: School | null | undefined, iso?: string | null) =>
  dateTime(iso) + (atSchool(school, iso) ? ` (${atSchool(school, iso)})` : "");
export const whenT = (school: School | null | undefined, iso?: string | null) =>
  time(iso) + (atSchool(school, iso) ? ` (${atSchool(school, iso)})` : "");

export const daysUntil = (d: string) => Math.round((+parse(d)! - +parse(localDayKey())!) / 86400000);

export const LANGS = ["English", "Spanish", "French", "Portuguese", "German", "Italian", "Dutch", "Arabic", "Mandarin",
  "Cantonese", "Japanese", "Korean", "Hindi", "Bengali", "Urdu", "Tamil", "Telugu", "Punjabi", "Russian",
  "Ukrainian", "Polish", "Turkish", "Persian", "Hebrew", "Greek", "Swedish", "Norwegian", "Danish", "Finnish",
  "Vietnamese", "Thai", "Indonesian", "Malay", "Tagalog", "Swahili", "Amharic", "Yoruba", "Hausa", "Igbo",
  "Zulu", "Xhosa", "Afrikaans", "Somali", "Haitian Creole"];

export const TIMEZONES: string[] = (() => {
  try {
    const f = (Intl as any).supportedValuesOf;
    if (f) return f("timeZone");
  } catch {}
  return require("./timezones").ALL_TIMEZONES;
})();
