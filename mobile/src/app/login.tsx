/* Universal sign-in: the account's role decides which portal opens. */
import React, { useEffect, useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { Redirect, router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, ApiError, DEFAULT_SERVER, normalizeServer, session } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Backdrop, Btn, Field, GradText, haptic, Input, Label, T } from "@/components/ui";
import { Icon, Logo } from "@/components/icons";
import { C, F } from "@/theme";

type Config = { demo: boolean; signup: boolean; demo_accounts: Record<string, string>; demo_password: string };
const DEMO: [string, string, string][] = [["parent", "Parent", "child"], ["student", "Student", "book"], ["teacher", "Teacher", "users"], ["admin", "Admin", "school"]];

export default function Login() {
  const { me, signIn } = useAuth();
  const insets = useSafeAreaInsets();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [cfg, setCfg] = useState<Config | null>(null);
  const [cfgErr, setCfgErr] = useState("");
  const [server, setServer] = useState(session.server);
  const [editServer, setEditServer] = useState(false);
  const [showCreds, setShowCreds] = useState(false);

  const loadConfig = async () => {
    setCfgErr("");
    try {
      setCfg(await api<Config>("/api/config", { timeout: 6000 }));
    } catch (e: any) {
      setCfg(null);
      setCfgErr(e.message);
    }
  };
  useEffect(() => {
    loadConfig();
  }, []);

  if (me) return <Redirect href="/home" />;

  const finish = async (res: { token?: string }) => {
    if (!res.token) throw new ApiError("This server is older than the app. Update Meridian on the server and try again.", 0);
    await signIn(res.token);
    haptic.success();
    router.replace("/home");
  };

  const submit = async () => {
    setErr("");
    if (!username.trim() || !password) return setErr("Enter your username and password.");
    try {
      await finish(await api("/api/login", { method: "POST", body: { username: username.trim(), password } }));
    } catch (e: any) {
      haptic.warn();
      setErr(e.message);
    }
  };
  const demo = (role: string) => async () => {
    setErr("");
    try {
      await finish(await api("/api/demo-login", { method: "POST", body: { role } }));
    } catch (e: any) {
      haptic.warn();
      setErr(e.message);
    }
  };
  const saveServer = async () => {
    await session.setServer(server);
    setServer(session.server);
    setEditServer(false);
    loadConfig();
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Backdrop />
      <LinearGradient colors={["rgba(255,122,217,0.12)", "rgba(5,6,11,0)"]} start={{ x: 1, y: 0 }} end={{ x: 0.3, y: 0.5 }} style={{ position: "absolute", inset: 0 } as any} pointerEvents="none" />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 36, paddingBottom: insets.bottom + 30, paddingHorizontal: 22, gap: 22 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Logo size={34} />
            <Text style={{ color: C.text, fontFamily: F.displayBold, fontSize: 22, letterSpacing: -0.6 }}>Meridian</Text>
          </View>
          <View style={{ gap: 2 }}>
            <Label style={{ marginBottom: 10 }}>● Where school and home meet</Label>
            <Text style={{ color: C.text, fontFamily: F.displayBold, fontSize: 36, letterSpacing: -1.4, lineHeight: 40 }}>Welcome</Text>
            <GradText size={40}>back.</GradText>
            <T muted style={{ marginTop: 6 }}>One sign-in for families, students, teachers and school leaders. Your account opens the right portal.</T>
          </View>

          <View style={{ gap: 14 }}>
            <Field label="Username">
              <Input value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} autoComplete="username" textContentType="username" placeholder="e.g. priya.sharma" returnKeyType="next" />
            </Field>
            <Field label="Password">
              <View>
                <Input value={password} onChangeText={setPassword} secureTextEntry={!show} autoComplete="current-password" textContentType="password" placeholder="Your password" returnKeyType="go" onSubmitEditing={submit} style={{ paddingRight: 64 }} />
                <Pressable onPress={() => setShow(!show)} hitSlop={8} style={{ position: "absolute", right: 14, top: 0, bottom: 0, justifyContent: "center" }}>
                  <Text style={{ color: C.cyan, fontFamily: F.medium, fontSize: 13.5 }}>{show ? "Hide" : "Show"}</Text>
                </Pressable>
              </View>
            </Field>
            {!!err && (
              <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                <Icon name="alert" size={16} color={C.rose} />
                <T style={{ color: C.rose, fontSize: 13.5, flex: 1 }}>{err}</T>
              </View>
            )}
            <Btn label="Sign in" icon="arrow" onPress={submit} full />
          </View>

          {cfg?.demo && (
            <View style={{ padding: 16, borderRadius: 20, borderWidth: 1, borderColor: "rgba(182,243,106,0.25)", backgroundColor: "rgba(182,243,106,0.05)", gap: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.lime }} />
                <Text style={{ color: C.text, fontFamily: F.semibold, fontSize: 14.5, flex: 1 }}>Try the demo school</Text>
              </View>
              <T muted style={{ fontSize: 13 }}>Alder Point International School, a fictional school. One tap signs you in.</T>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {DEMO.map(([r, l, ic]) => (
                  <Btn key={r} small variant="ghost" icon={ic as any} label={l} onPress={demo(r)} style={{ flexBasis: "47%", flexGrow: 1 }} full />
                ))}
              </View>
              <Pressable onPress={() => setShowCreds(!showCreds)}>
                <Text style={{ color: C.text3, fontFamily: F.medium, fontSize: 12.5 }}>{showCreds ? "Hide" : "Show"} demo usernames & password</Text>
              </Pressable>
              {showCreds && (
                <View style={{ gap: 3 }}>
                  {Object.entries(cfg.demo_accounts).map(([r, u]) => (
                    <T key={r} dim mono style={{ fontSize: 12 }}>{r}: {u}</T>
                  ))}
                  <T dim mono style={{ fontSize: 12 }}>password: {cfg.demo_password}</T>
                </View>
              )}
            </View>
          )}

          {!!cfgErr && (
            <View style={{ padding: 14, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,197,107,0.3)", backgroundColor: "rgba(255,197,107,0.06)", gap: 8 }}>
              <T style={{ color: C.amber, fontFamily: F.semibold, fontSize: 13.5 }}>Can't reach the server</T>
              <T muted style={{ fontSize: 13 }}>{cfgErr}</T>
              <Btn small variant="ghost" label="Try again" onPress={loadConfig} />
            </View>
          )}

          <View style={{ gap: 10 }}>
            {(!cfg || cfg.signup) && (
              <Pressable onPress={() => Linking.openURL(session.server + "/register")} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icon name="school" size={16} color={C.text2} />
                <T muted style={{ fontSize: 13.5 }}>New school? <Text style={{ color: C.cyan }}>Create it on the website</Text></T>
              </Pressable>
            )}
            <Pressable onPress={() => setEditServer(!editServer)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="server" size={16} color={C.text3} />
              <T dim style={{ fontSize: 12.5, flex: 1 }} numberOfLines={1}>Server: {session.server}</T>
              <Text style={{ color: C.text2, fontFamily: F.medium, fontSize: 12.5 }}>{editServer ? "Close" : "Change"}</Text>
            </Pressable>
            {editServer && (
              <View style={{ gap: 10 }}>
                <Input value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder={DEFAULT_SERVER} />
                <T dim style={{ fontSize: 12 }}>iOS Simulator: http://localhost:8078 · Android emulator: http://10.0.2.2:8078 · A phone: http://&lt;your Mac's LAN IP&gt;:8078 (start the server with HOST=0.0.0.0)</T>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Btn small label="Save & connect" onPress={saveServer} />
                  <Btn small variant="ghost" label="Reset" onPress={async () => { setServer(DEFAULT_SERVER); await session.setServer(DEFAULT_SERVER); setServer(session.server); loadConfig(); }} />
                </View>
                <T dim style={{ fontSize: 11 }}>{normalizeServer(server) !== session.server ? "Not saved yet." : ""}</T>
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
