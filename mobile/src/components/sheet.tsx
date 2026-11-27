/* Bottom sheets, toasts, confirm dialogs and other overlay pieces. */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Alert, Animated, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets, SafeAreaProvider } from "react-native-safe-area-context";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { C, F } from "@/theme";
import { Icon } from "./icons";
import { Btn, Divider, haptic, Input, T } from "./ui";
import { richParts } from "@/lib/format";

/* ───────── toasts ───────── */
type ToastFn = (msg: string, err?: boolean) => void;
const ToastCtx = createContext<ToastFn>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);
  const op = useRef(new Animated.Value(0)).current;
  const timer = useRef<any>(null);
  const insets = useSafeAreaInsets();
  const show: ToastFn = useCallback((text, err = false) => {
    if (text === "Signed out") return;
    clearTimeout(timer.current);
    setMsg({ text, err });
    err ? haptic.warn() : haptic.success();
    Animated.timing(op, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    timer.current = setTimeout(() => Animated.timing(op, { toValue: 0, duration: 260, useNativeDriver: true }).start(() => setMsg(null)), err ? 4800 : 2600);
  }, [op]);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <Animated.View pointerEvents="none" style={{ position: "absolute", left: 16, right: 16, top: insets.top + 8, opacity: op, transform: [{ translateY: op.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] }) }] }}>
          <View style={{ padding: 14, borderRadius: 16, backgroundColor: msg.err ? "#3a1620" : "#17203a", borderWidth: 1, borderColor: msg.err ? "rgba(255,107,129,0.5)" : "rgba(155,140,255,0.45)", flexDirection: "row", gap: 10, alignItems: "center" }}>
            <Icon name={msg.err ? "alert" : "check"} size={18} color={msg.err ? C.rose : C.lime} />
            <T style={{ flex: 1, fontSize: 14 }}>{msg.text}</T>
          </View>
        </Animated.View>
      )}
    </ToastCtx.Provider>
  );
}

/* ───────── confirm (native alert) ───────── */
export const confirm = (title: string, text: string, ok = "Confirm", danger = false) =>
  new Promise<boolean>((resolve) =>
    Alert.alert(title, text, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: ok, style: danger ? "destructive" : "default", onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) })
  );

/* ───────── sheets ───────── */
type SheetCtx = { open: (el: React.ReactElement) => void; close: () => void };
const SheetContext = createContext<SheetCtx>({ open: () => {}, close: () => {} });
export const useSheet = () => useContext(SheetContext);

export function SheetHost({ children }: { children: React.ReactNode }) {
  const [el, setEl] = useState<React.ReactElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [key, setKey] = useState(0);
  // iOS can't present a sheet while the previous one is still animating away, so an open()
  // that arrives mid-dismissal waits for it to finish instead of being silently dropped.
  const dismissing = useRef(false);
  const pending = useRef<React.ReactElement | null>(null);
  const fallback = useRef<any>(null);
  const present = useCallback((e: React.ReactElement) => {
    setEl(e);
    setKey((k) => k + 1);
    setVisible(true);
  }, []);
  const dismissed = useCallback(() => {
    if (!dismissing.current) return;
    dismissing.current = false;
    clearTimeout(fallback.current);
    const next = pending.current;
    pending.current = null;
    if (next) setTimeout(() => present(next), 50);
    else setEl(null);
  }, [present]);
  const open = useCallback((e: React.ReactElement) => {
    if (dismissing.current) pending.current = e;
    else present(e);
  }, [present]);
  const close = useCallback(() => {
    setVisible(false);
    dismissing.current = true;
    clearTimeout(fallback.current);
    fallback.current = setTimeout(dismissed, 700); // onDismiss isn't guaranteed on every platform
  }, [dismissed]);
  return (
    <SheetContext.Provider value={{ open, close }}>
      {children}
      <Modal
        visible={visible}
        animationType="slide"
        presentationStyle={Platform.OS === "ios" ? "pageSheet" : "fullScreen"}
        onRequestClose={close}
        onDismiss={dismissed}
      >
        <SafeAreaProvider>
          <View key={key} style={{ flex: 1, backgroundColor: C.panel }}>{el}</View>
        </SafeAreaProvider>
      </Modal>
    </SheetContext.Provider>
  );
}

export type SheetAction = { label: string; variant?: "aurora" | "ghost" | "soft" | "danger"; icon?: any; onPress?: () => Promise<any> | any };

/** Frame for a sheet's content: title, scrolling body, sticky action bar. */
export function SheetFrame({ title, sub, actions = [], children, noClose, scroll = true }: { title: string; sub?: string; actions?: SheetAction[]; children: React.ReactNode; noClose?: boolean; scroll?: boolean }) {
  const { close } = useSheet();
  const insets = useSafeAreaInsets();
  const [err, setErr] = useState("");
  const run = (a: SheetAction) => async () => {
    setErr("");
    if (!a.onPress) return close();
    try {
      await a.onPress();
    } catch (e: any) {
      haptic.warn();
      setErr(e?.message || "Something went wrong.");
    }
  };
  const Body = scroll ? ScrollView : View;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <View style={{ paddingTop: Platform.OS === "ios" ? 10 : insets.top + 10, alignItems: "center" }}>
        <View style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: C.line2 }} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontFamily: F.displayBold, fontSize: 22, letterSpacing: -0.6 }}>{title}</Text>
          {!!sub && <T muted style={{ fontSize: 13.5, marginTop: 4, lineHeight: 19 }}>{sub}</T>}
        </View>
        {!noClose && (
          <Pressable accessibilityLabel="Close" hitSlop={10} onPress={close} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(255,255,255,0.08)", alignItems: "center", justifyContent: "center" }}>
            <Icon name="x" size={17} color={C.text2} />
          </Pressable>
        )}
      </View>
      <Divider />
      <Body style={{ flex: 1 }} contentContainerStyle={scroll ? { padding: 18, gap: 16, paddingBottom: 30 } : undefined} keyboardShouldPersistTaps="handled">
        {children}
      </Body>
      {(actions.length > 0 || !!err) && (
        <View style={{ borderTopWidth: 1, borderTopColor: C.line, paddingHorizontal: 18, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 12) + 4, gap: 10, backgroundColor: C.panel }}>
          {!!err && (
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <Icon name="alert" size={16} color={C.rose} />
              <T style={{ color: C.rose, fontSize: 13.5, flex: 1 }}>{err}</T>
            </View>
          )}
          <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
            {actions.map((a, i) => (
              <Btn key={i} label={a.label} icon={a.icon} variant={a.variant || "ghost"} onPress={run(a)} style={i === actions.length - 1 ? { flexGrow: 1 } : undefined} full={i === actions.length - 1} />
            ))}
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

/* ───────── select: an inline, expandable option list (works inside sheets) ───────── */
export function Select<V extends string | number | null>({ value, options, onChange, placeholder = "Choose…", searchable }: {
  value: V; options: { value: V; label: string; sub?: string }[]; onChange: (v: V) => void; placeholder?: string; searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const cur = options.find((o) => o.value === value);
  const shown = q ? options.filter((o) => (o.label + " " + (o.sub || "")).toLowerCase().includes(q.toLowerCase())) : options;
  return (
    <View style={{ borderRadius: 14, backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: open ? C.violet : C.line2, overflow: "hidden" }}>
      <Pressable onPress={() => { haptic.tap(); setOpen(!open); }} style={{ minHeight: 48, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 8 }}>
        <T style={{ flex: 1, color: cur ? C.text : C.text3, fontSize: 16 }} numberOfLines={1}>{cur ? cur.label : placeholder}</T>
        <View style={{ transform: [{ rotate: open ? "-90deg" : "90deg" }] }}><Icon name="chevron" size={16} color={C.text3} /></View>
      </Pressable>
      {open && (
        <View style={{ borderTopWidth: 1, borderTopColor: C.line }}>
          {searchable && (
            <View style={{ padding: 8 }}>
              <Input value={q} onChangeText={setQ} placeholder="Search" style={{ minHeight: 40 }} autoCorrect={false} />
            </View>
          )}
          <ScrollView style={{ maxHeight: 260 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {shown.map((o) => (
              <Pressable key={String(o.value)} onPress={() => { haptic.tap(); onChange(o.value); setOpen(false); setQ(""); }} style={({ pressed }) => ({ paddingHorizontal: 14, paddingVertical: 11, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: pressed ? "rgba(255,255,255,0.06)" : o.value === value ? "rgba(155,140,255,0.12)" : "transparent" })}>
                <View style={{ flex: 1 }}>
                  <T style={{ fontSize: 15 }}>{o.label}</T>
                  {!!o.sub && <T dim style={{ fontSize: 12 }}>{o.sub}</T>}
                </View>
                {o.value === value && <Icon name="check" size={16} color={C.violet} />}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

/* ───────── date / time ───────── */
export function DateField({ value, onChange, mode = "date" }: { value: Date | null; onChange: (d: Date) => void; mode?: "date" | "time" | "datetime" }) {
  if (Platform.OS === "ios") {
    return (
      <View style={{ alignItems: "flex-start" }}>
        <DateTimePicker value={value || new Date()} mode={mode} display="compact" themeVariant="dark" accentColor={C.violet} onChange={(_, d) => d && onChange(d)} />
      </View>
    );
  }
  const label = value
    ? mode === "time" ? value.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
      : mode === "date" ? value.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })
        : value.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
    : "Pick…";
  const openPicker = () => {
    const base = value || new Date();
    if (mode === "datetime") {
      DateTimePickerAndroid.open({ value: base, mode: "date", onChange: (e, d) => {
        if (e.type !== "set" || !d) return;
        DateTimePickerAndroid.open({ value: d, mode: "time", onChange: (e2, t) => e2.type === "set" && t && onChange(t) });
      } });
    } else DateTimePickerAndroid.open({ value: base, mode, onChange: (e, d) => e.type === "set" && d && onChange(d) });
  };
  return <Btn small variant="ghost" icon={mode === "time" ? "clock" : "calendar"} label={label} onPress={openPicker} />;
}

/* ───────── message bodies: [[time:ISO]] in local time, tappable links ───────── */
export function Rich({ body, style }: { body: string; style?: any }) {
  return (
    <Text style={[{ color: C.text, fontFamily: F.sans, fontSize: 15.5, lineHeight: 22 }, style]}>
      {richParts(body).map((p, i) =>
        p.t === "time" ? <Text key={i} style={{ fontFamily: F.bold, color: C.cyan }}>{p.v}</Text>
          : p.t === "link" ? <Text key={i} style={{ color: C.cyan, textDecorationLine: "underline" }} onPress={() => Linking.openURL(p.v)}>{p.v}</Text>
            : <Text key={i}>{p.v}</Text>
      )}
    </Text>
  );
}

/** Run an async action and toast its error (for buttons outside sheets). */
export function useRun() {
  const toast = useToast();
  return useCallback(
    (fn: () => Promise<any>) => async () => {
      try {
        await fn();
      } catch (e: any) {
        toast(e?.message || "Something went wrong.", true);
      }
    },
    [toast]
  );
}

export function useInterval(fn: () => void, ms: number | null) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (ms == null) return;
    const t = setInterval(() => ref.current(), ms);
    return () => clearInterval(t);
  }, [ms]);
}
