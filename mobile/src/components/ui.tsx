/* Meridian UI kit for phones: dark glass cards, aurora buttons, chips, avatars… */
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleProp,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Defs, LinearGradient as SvgGrad, Stop } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { AURORA, C, F, Tone, roleTone, toneColor } from "@/theme";
import { Icon, IconName } from "./icons";
import { initials } from "@/lib/format";

export const haptic = {
  tap: () => Haptics.selectionAsync().catch(() => {}),
  light: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
  success: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
  warn: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}),
};

/* ── text ── */
export function T({ style, muted, dim, mono, children, ...rest }: React.ComponentProps<typeof Text> & { muted?: boolean; dim?: boolean; mono?: boolean }) {
  return (
    <Text
      {...rest}
      style={[{ color: muted ? C.text2 : dim ? C.text3 : C.text, fontFamily: mono ? F.mono : F.sans, fontSize: 15, lineHeight: 21 }, style]}
    >
      {children}
    </Text>
  );
}
export const H = ({ style, ...p }: React.ComponentProps<typeof Text>) => (
  <Text {...p} style={[{ color: C.text, fontFamily: F.display, fontSize: 17, letterSpacing: -0.3 }, style]} />
);
export const Label = ({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) => (
  <Text style={[{ color: C.text3, fontFamily: F.mono, fontSize: 10.5, letterSpacing: 1.6, textTransform: "uppercase" }, style]}>{children}</Text>
);

/** Aurora-gradient text (single line): each letter takes a color interpolated along the
 *  aurora stops. Plain <Text>, so it always uses the loaded custom font (SVG text didn't on cold start). */
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => {
  const [x, y] = [hex(a), hex(b)];
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
};
export const auroraAt = (t: number) => (t <= 0.5 ? mix(AURORA[0], AURORA[1], t / 0.5) : mix(AURORA[1], AURORA[2], (t - 0.5) / 0.5));
export function GradText({ children, size = 34, font = F.serif }: { children: string; size?: number; font?: string }) {
  const chars = Array.from(children);
  const n = Math.max(1, chars.length - 1);
  return (
    <Text style={{ fontFamily: font, fontSize: size, lineHeight: Math.round(size * 1.25), alignSelf: "flex-start" }}>
      {chars.map((ch, i) => (
        <Text key={i} style={{ color: auroraAt(i / n) }}>{ch}</Text>
      ))}
    </Text>
  );
}

/* ── layout ── */
type ScreenProps = {
  title?: string;
  sub?: string;
  right?: React.ReactNode;
  onRefresh?: () => Promise<any>;
  children: React.ReactNode;
  scroll?: boolean;
  largeHeader?: boolean; // tab roots draw their own header; pushed screens use the native one
  pad?: boolean;
};
export function Screen({ title, sub, right, onRefresh, children, scroll = true, largeHeader = false, pad = true }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);
  const header = largeHeader && title ? (
    <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 18, paddingBottom: 6, flexDirection: "row", alignItems: "flex-end", gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.text, fontFamily: F.displayBold, fontSize: 30, letterSpacing: -1 }}>{title}</Text>
        {!!sub && <T muted style={{ fontSize: 13.5, marginTop: 2 }} numberOfLines={1}>{sub}</T>}
      </View>
      {right}
    </View>
  ) : null;
  if (!scroll)
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <Backdrop />
        {header}
        {children}
      </View>
    );
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Backdrop />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40, gap: 14 }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.violet} colors={[C.violet]} /> : undefined}
      >
        {header}
        <View style={{ paddingHorizontal: pad ? 16 : 0, gap: 14, paddingTop: largeHeader ? 4 : 12 }}>{children}</View>
      </ScrollView>
    </View>
  );
}

/** Soft aurora glow behind content, like the web portal background. */
export function Backdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={["rgba(93,228,255,0.10)", "rgba(155,140,255,0.06)", "rgba(5,6,11,0)"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.7, y: 0.45 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

export function Card({ children, style, pad = 16 }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; pad?: number }) {
  return <View style={[s.card, { padding: pad }, style]}>{children}</View>;
}

export function CardHead({ title, icon, action, onAction, right }: { title: string; icon?: IconName; action?: string; onAction?: () => void; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 }}>
      {icon && <Icon name={icon} size={17} color={C.violet} />}
      <H style={{ flex: 1, fontSize: 16 }}>{title}</H>
      {right}
      {action && (
        <Pressable hitSlop={10} onPress={onAction}>
          <Text style={{ color: C.cyan, fontFamily: F.medium, fontSize: 13 }}>{action} →</Text>
        </Pressable>
      )}
    </View>
  );
}

export function Row({ left, title, sub, right, onPress, unread, style, subLines = 2 }: {
  left?: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode; onPress?: () => void; unread?: boolean; style?: StyleProp<ViewStyle>; subLines?: number;
}) {
  const body = (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }, style]}>
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        {typeof title === "string" ? <T style={{ fontFamily: unread ? F.bold : F.semibold, fontSize: 15 }} numberOfLines={1}>{title}</T> : title}
        {sub != null && (typeof sub === "string" ? <T muted style={{ fontSize: 13, lineHeight: 18, marginTop: 1 }} numberOfLines={subLines}>{sub}</T> : sub)}
      </View>
      {right}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      {body}
    </Pressable>
  );
}

export const Divider = () => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: C.line2 }} />;

export function List<X>({ items, render, empty }: { items: X[]; render: (x: X, i: number) => React.ReactNode; empty?: React.ReactNode }) {
  if (!items.length) return <>{empty ?? null}</>;
  return (
    <View>
      {items.map((x, i) => (
        <View key={i}>
          {i > 0 && <Divider />}
          {render(x, i)}
        </View>
      ))}
    </View>
  );
}

/* ── chips, badges, avatars ── */
export function Chip({ label, tone = "plain", icon, style }: { label: string; tone?: Tone; icon?: IconName; style?: StyleProp<ViewStyle> }) {
  const col = toneColor(tone);
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: tone === "plain" ? "rgba(255,255,255,0.06)" : col + "22", borderWidth: 1, borderColor: tone === "plain" ? C.line : col + "40" }, style]}>
      {icon && <Icon name={icon} size={12} color={col} />}
      <Text style={{ color: tone === "plain" ? C.text2 : col, fontFamily: F.medium, fontSize: 11.5 }} numberOfLines={1}>{label}</Text>
    </View>
  );
}
export const Chips = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{children}</View>;

export function Badge({ n, color = C.pink }: { n: number; color?: string }) {
  if (!n) return null;
  return (
    <View style={{ minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 10, backgroundColor: color, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: C.bg, fontFamily: F.bold, fontSize: 11 }}>{n}</Text>
    </View>
  );
}

const AV_GRAD: Record<string, [string, string]> = {
  teacher: ["#9b8cff", "#5de4ff"], admin: ["#ffc56b", "#ff7ad9"], student: ["#ff7ad9", "#9b8cff"], parent: ["#5de4ff", "#b6f36a"], "": ["#3a4157", "#262b3d"],
};
export function Avatar({ name, role = "", size = 38 }: { name?: string; role?: string; size?: number }) {
  return (
    <LinearGradient colors={AV_GRAD[role] || AV_GRAD[""]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: C.bg, fontFamily: F.bold, fontSize: size * 0.36 }}>{initials(name)}</Text>
    </LinearGradient>
  );
}

export function KindIcon({ kind, size = 38 }: { kind: "attendance" | "progress" | "conference" | "megaphone" | "alert"; size?: number }) {
  const map: Record<string, [IconName, string]> = {
    attendance: ["check", C.amber], progress: ["chart", C.pink], conference: ["clock", C.cyan], megaphone: ["megaphone", C.violet], alert: ["alert", C.rose],
  };
  const [ic, col] = map[kind];
  return (
    <View style={{ width: size, height: size, borderRadius: 12, backgroundColor: col + "22", borderWidth: 1, borderColor: col + "40", alignItems: "center", justifyContent: "center" }}>
      <Icon name={ic} size={size * 0.48} color={col} />
    </View>
  );
}

export function DateTile({ big, small, hot }: { big: string | number; small: string; hot?: boolean }) {
  return (
    <View style={{ width: 46, height: 48, borderRadius: 12, backgroundColor: hot ? "rgba(255,107,129,0.16)" : C.panel3, borderWidth: 1, borderColor: hot ? "rgba(255,107,129,0.4)" : C.line, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: hot ? C.rose : C.text, fontFamily: F.displayBold, fontSize: 18, lineHeight: 20 }}>{big}</Text>
      <Text style={{ color: C.text3, fontFamily: F.mono, fontSize: 9.5, textTransform: "uppercase" }}>{small}</Text>
    </View>
  );
}

/* ── buttons ── */
type BtnProps = { label: string; onPress?: () => any; variant?: "aurora" | "ghost" | "soft" | "danger" | "white"; small?: boolean; icon?: IconName; disabled?: boolean; style?: StyleProp<ViewStyle>; full?: boolean };
export function Btn({ label, onPress, variant = "aurora", small, icon, disabled, style, full }: BtnProps) {
  const [busy, setBusy] = useState(false);
  const fg = variant === "aurora" || variant === "white" ? C.bg : variant === "danger" ? "#ffb3bf" : variant === "soft" ? "#d6d0ff" : C.text;
  const h = small ? 36 : 48;
  const press = async () => {
    if (!onPress || busy) return;
    haptic.light();
    setBusy(true);
    try {
      await onPress();
    } finally {
      setBusy(false);
    }
  };
  const inner = (
    <View style={{ height: h, paddingHorizontal: small ? 14 : 20, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 }}>
      {busy ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon name={icon} size={small ? 15 : 18} color={fg} /> : null}
      <Text style={{ color: fg, fontFamily: F.semibold, fontSize: small ? 13.5 : 15.5 }} numberOfLines={1}>{label}</Text>
    </View>
  );
  const bg = variant === "ghost" ? "rgba(255,255,255,0.05)" : variant === "soft" ? "rgba(155,140,255,0.16)" : variant === "danger" ? "rgba(255,107,129,0.16)" : "#fff";
  return (
    <Pressable onPress={press} disabled={disabled || busy} style={({ pressed }) => [{ opacity: disabled ? 0.45 : pressed ? 0.75 : 1, transform: [{ scale: pressed ? 0.98 : 1 }], alignSelf: full ? "stretch" : "flex-start" }, style]}>
      {variant === "aurora" ? (
        <LinearGradient colors={[...AURORA]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ borderRadius: 999 }}>
          {inner}
        </LinearGradient>
      ) : (
        <View style={{ borderRadius: 999, backgroundColor: bg, borderWidth: variant === "ghost" ? 1 : 0, borderColor: C.line2 }}>{inner}</View>
      )}
    </Pressable>
  );
}

export function IconBtn({ icon, onPress, color = C.text, label, badge }: { icon: IconName; onPress: () => void; color?: string; label: string; badge?: number }) {
  return (
    <Pressable accessibilityLabel={label} hitSlop={8} onPress={() => { haptic.tap(); onPress(); }} style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: C.line })}>
      <Icon name={icon} size={19} color={color} />
      {!!badge && <View style={{ position: "absolute", top: -4, right: -4 }}><Badge n={badge} /></View>}
    </Pressable>
  );
}

/** Round aurora "+" button for screen headers. */
export function PlusBtn({ onPress, label, icon = "plus" }: { onPress: () => void; label: string; icon?: IconName }) {
  return (
    <Pressable accessibilityLabel={label} onPress={() => { haptic.light(); onPress(); }} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <LinearGradient colors={[...AURORA]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={20} color={C.bg} width={2.2} />
      </LinearGradient>
    </Pressable>
  );
}

/* ── states ── */
export function Empty({ icon = "spark", title, text, children }: { icon?: IconName; title: string; text?: string; children?: React.ReactNode }) {
  return (
    <View style={{ alignItems: "center", paddingVertical: 22, paddingHorizontal: 10, gap: 6 }}>
      <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: "rgba(155,140,255,0.12)", alignItems: "center", justifyContent: "center", marginBottom: 4 }}>
        <Icon name={icon} size={22} color={C.violet} />
      </View>
      <T style={{ fontFamily: F.semibold, textAlign: "center" }}>{title}</T>
      {!!text && <T muted style={{ fontSize: 13.5, textAlign: "center" }}>{text}</T>}
      {children}
    </View>
  );
}

export function Loading() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 40, backgroundColor: C.bg }}>
      <ActivityIndicator color={C.violet} />
    </View>
  );
}

export function ErrorView({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <Card>
      <Empty icon="alert" title="Something went wrong" text={error}>
        {onRetry && <Btn small variant="ghost" label="Try again" onPress={onRetry} style={{ marginTop: 8 }} />}
      </Empty>
    </Card>
  );
}

/* ── stats ── */
export function Meter({ value, color = C.lime }: { value: number; color?: string }) {
  return (
    <View style={{ height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.08)", overflow: "hidden", marginTop: 8 }}>
      <View style={{ width: `${Math.max(0, Math.min(100, value))}%`, height: 5, borderRadius: 3, backgroundColor: color }} />
    </View>
  );
}

export function Stat({ label, value, sub, color = C.cyan, meter, valueColor }: { label: string; value: string | number; sub?: string; color?: string; meter?: number; valueColor?: string }) {
  return (
    <View style={[s.card, { padding: 14, flexBasis: "47%", flexGrow: 1 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
        <Label>{label}</Label>
      </View>
      <Text style={{ color: valueColor || C.text, fontFamily: F.displayBold, fontSize: 28, letterSpacing: -1, marginTop: 6 }}>{value}</Text>
      {!!sub && <T dim style={{ fontSize: 12, lineHeight: 16 }}>{sub}</T>}
      {meter != null && <Meter value={meter} color={color} />}
    </View>
  );
}
export const Stats = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>{children}</View>;

export function Ring({ value, label, colors = [C.cyan, C.violet], size = 92 }: { value: number | null | undefined; label: string; colors?: [string, string]; size?: number }) {
  const v = value == null ? 0 : Math.max(0, Math.min(100, value));
  const r = 42, circ = 2 * Math.PI * r;
  return (
    <View style={{ alignItems: "center", width: size + 10 }}>
      <View style={{ width: size, height: size }}>
        <Svg viewBox="0 0 100 100" width={size} height={size}>
          <Defs>
            <SvgGrad id={"rg" + label.length} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={colors[0]} />
              <Stop offset="1" stopColor={colors[1]} />
            </SvgGrad>
          </Defs>
          <Circle cx={50} cy={50} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={8} />
          <Circle cx={50} cy={50} r={r} fill="none" stroke={`url(#rg${label.length})`} strokeWidth={8} strokeLinecap="round" strokeDasharray={`${(v / 100) * circ} ${circ}`} transform="rotate(-90 50 50)" />
        </Svg>
        <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
          <Text style={{ color: C.text, fontFamily: F.displayBold, fontSize: 20 }}>{value == null ? "—" : Math.round(value) + "%"}</Text>
        </View>
      </View>
      <T dim style={{ fontSize: 11.5, textAlign: "center", marginTop: 4 }}>{label}</T>
    </View>
  );
}

export function Bars({ data, color = C.cyan }: { data: { l: string; v: number }[]; color?: string }) {
  const max = Math.max(1, ...data.map((d) => d.v));
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", height: 120, gap: 4, marginTop: 8 }}>
      {data.map((d, i) => (
        <View key={i} style={{ flex: 1, alignItems: "center", gap: 4 }}>
          <View style={{ height: 92, justifyContent: "flex-end", width: "100%" }}>
            <LinearGradient colors={[color, color + "55"]} style={{ height: Math.max(2, (92 * d.v) / max), borderRadius: 4, width: "100%" }} />
          </View>
          <Text style={{ color: C.text3, fontFamily: F.mono, fontSize: 8.5 }} numberOfLines={1}>{d.l}</Text>
        </View>
      ))}
    </View>
  );
}

/* ── forms ── */
export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: C.text2, fontFamily: F.medium, fontSize: 13 }}>{label}</Text>
      {children}
      {!!hint && <T dim style={{ fontSize: 12, lineHeight: 16 }}>{hint}</T>}
    </View>
  );
}

export const Input = React.forwardRef<any, TextInputProps & { multiline?: boolean }>(function Input({ style, multiline, ...p }, ref) {
  return (
    <TextInput
      ref={ref}
      placeholderTextColor={C.text3}
      selectionColor={C.violet}
      keyboardAppearance="dark"
      multiline={multiline}
      {...p}
      style={[
        { minHeight: multiline ? 96 : 48, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: C.line2, color: C.text, fontFamily: F.sans, fontSize: 16, paddingHorizontal: 14, paddingTop: multiline ? 12 : 0, paddingBottom: multiline ? 12 : 0, textAlignVertical: multiline ? "top" : "center" },
        style,
      ]}
    />
  );
});

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (s: string) => void; placeholder: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 44, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: C.line, paddingHorizontal: 12 }}>
      <Icon name="search" size={17} color={C.text3} />
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={C.text3} keyboardAppearance="dark" clearButtonMode="while-editing" autoCorrect={false} style={{ flex: 1, color: C.text, fontFamily: F.sans, fontSize: 15.5 }} />
    </View>
  );
}

export function Toggle({ label, value, onChange, sub }: { label: string; value: boolean; onChange: (v: boolean) => void; sub?: string }) {
  return (
    <Pressable onPress={() => { haptic.tap(); onChange(!value); }} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 }}>
      <View style={{ flex: 1 }}>
        <T style={{ fontSize: 14.5 }}>{label}</T>
        {!!sub && <T dim style={{ fontSize: 12 }}>{sub}</T>}
      </View>
      <Switch value={value} onValueChange={(v) => { haptic.tap(); onChange(v); }} trackColor={{ true: C.violet, false: C.panel3 }} thumbColor={Platform.OS === "android" ? "#fff" : undefined} ios_backgroundColor={C.panel3} />
    </Pressable>
  );
}

export function CheckRow({ checked, onPress, children }: { checked: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable onPress={() => { haptic.tap(); onPress(); }} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: checked ? C.violet : C.line2, backgroundColor: checked ? C.violet : "transparent", alignItems: "center", justifyContent: "center" }}>
        {checked && <Icon name="check" size={15} color={C.bg} width={2.6} />}
      </View>
      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>{children}</View>
    </Pressable>
  );
}

/** Horizontal pill tabs / filters. */
export function Pills<K extends string>({ items, value, onChange }: { items: [K, string, number?][]; value: K; onChange: (k: K) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }}>
      {items.map(([k, l, n]) => {
        const on = k === value;
        return (
          <Pressable key={k} onPress={() => { haptic.tap(); onChange(k); }} style={{ height: 36, paddingHorizontal: 14, borderRadius: 18, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: on ? C.text : "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: on ? C.text : C.line }}>
            <Text style={{ color: on ? C.bg : C.text2, fontFamily: F.semibold, fontSize: 13.5 }}>{l}</Text>
            {n != null && <Text style={{ color: on ? C.bg : C.text3, fontFamily: F.mono, fontSize: 11.5 }}>{n}</Text>}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Note({ icon = "alert", children, tone = "violet" }: { icon?: IconName; children: React.ReactNode; tone?: Tone }) {
  const col = toneColor(tone);
  return (
    <View style={{ flexDirection: "row", gap: 10, padding: 12, borderRadius: 14, backgroundColor: col + "14", borderWidth: 1, borderColor: col + "33", alignItems: "flex-start" }}>
      <Icon name={icon} size={17} color={col} />
      <T muted style={{ flex: 1, fontSize: 13, lineHeight: 18 }}>{children}</T>
    </View>
  );
}

export function RoleChip({ role }: { role: string }) {
  const L: Record<string, string> = { parent: "Parent", teacher: "Teacher", admin: "Administrator", student: "Student" };
  return <Chip label={L[role] || role} tone={roleTone(role)} />;
}

export const s = StyleSheet.create({
  card: { backgroundColor: C.glass, borderRadius: 20, borderWidth: 1, borderColor: C.line },
});
