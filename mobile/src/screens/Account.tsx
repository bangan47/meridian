import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/nav";
import { LANGS } from "@/lib/format";
import { Avatar, Backdrop, Btn, Card, CardHead, Chip, Field, Input, Screen, T, haptic } from "@/components/ui";
import { Select, confirm, useToast } from "@/components/sheet";
import { Logo } from "@/components/icons";
import { C, F, roleTone } from "@/theme";

export const langOptions = LANGS.map((l) => ({ value: l, label: l }));

export function AccountScreen() {
  const { me, school } = useMe();
  const { reloadMe, signOut } = useAuth();
  const toast = useToast();
  const [p, setP] = useState({ display_name: me.display_name, email: me.email, phone: me.phone, language: me.language });
  const [pw, setPw] = useState({ current: "", new: "", confirm: "" });
  const saveProfile = async () => {
    try {
      await api("/api/me", { method: "PATCH", body: p });
      await reloadMe();
      toast("Profile saved");
    } catch (e: any) {
      toast(e.message, true);
    }
  };
  const savePw = async () => {
    if (pw.new !== pw.confirm) return toast("The new passwords don't match.", true);
    try {
      await api("/api/me/password", { method: "POST", body: { current: pw.current, new: pw.new } });
      setPw({ current: "", new: "", confirm: "" });
      toast("Password updated");
    } catch (e: any) {
      toast(e.message, true);
    }
  };
  return (
    <Screen>
      <Card style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <Avatar name={me.display_name} role={me.role} size={54} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ color: C.text, fontFamily: F.display, fontSize: 19 }}>{me.display_name}</Text>
          <T dim mono style={{ fontSize: 12 }}>@{me.username}</T>
          <Chip label={`${ROLE_LABEL[me.role]} · ${school.name}`} tone={roleTone(me.role)} />
        </View>
      </Card>
      <Card style={{ gap: 14 }}>
        <CardHead title="Your profile" icon="user" />
        <Field label="Name"><Input value={p.display_name} onChangeText={(v) => setP({ ...p, display_name: v })} maxLength={80} autoCorrect={false} autoCapitalize="words" textContentType="name" /></Field>
        <Field label="Email"><Input value={p.email} onChangeText={(v) => setP({ ...p, email: v })} keyboardType="email-address" autoCapitalize="none" maxLength={120} /></Field>
        <Field label="Phone"><Input value={p.phone} onChangeText={(v) => setP({ ...p, phone: v })} keyboardType="phone-pad" maxLength={40} /></Field>
        <Field label="Preferred language" hint={me.role === "parent" ? "Your children's teachers see this, so they know when to bring in an interpreter or translate." : "Shown to families and colleagues you message."}>
          <Select value={p.language} options={langOptions} onChange={(v) => setP({ ...p, language: v })} searchable />
        </Field>
        <Btn label="Save profile" onPress={saveProfile} />
      </Card>
      <Card style={{ gap: 14 }}>
        <CardHead title="Change password" icon="key" />
        <Field label="Current password"><Input value={pw.current} onChangeText={(v) => setPw({ ...pw, current: v })} secureTextEntry textContentType="password" /></Field>
        <Field label="New password" hint="At least 10 characters. Changing it signs you out on other devices."><Input value={pw.new} onChangeText={(v) => setPw({ ...pw, new: v })} secureTextEntry textContentType="newPassword" /></Field>
        <Field label="Confirm new password"><Input value={pw.confirm} onChangeText={(v) => setPw({ ...pw, confirm: v })} secureTextEntry textContentType="newPassword" /></Field>
        <Btn label="Update password" onPress={savePw} />
      </Card>
      <Btn variant="danger" icon="logout" label="Sign out" full onPress={async () => { if (await confirm("Sign out?", "You'll need your username and password to sign back in.", "Sign out", true)) await signOut(); }} />
    </Screen>
  );
}

/** Blocking screen after signing in with a temporary password (must_change_pw). */
export function ForcePassword() {
  const { setMustChange, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [pw, setPw] = useState({ current: "", new: "", confirm: "" });
  const [err, setErr] = useState("");
  const save = async () => {
    setErr("");
    if (pw.new !== pw.confirm) return setErr("The new passwords don't match.");
    try {
      await api("/api/me/password", { method: "POST", body: { current: pw.current, new: pw.new } });
      setMustChange(false);
      haptic.success();
      toast("All set. Welcome to Meridian!");
    } catch (e: any) {
      haptic.warn();
      setErr(e.message);
    }
  };
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Backdrop />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 40, paddingHorizontal: 22, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <Logo size={40} />
          <Text style={{ color: C.text, fontFamily: F.displayBold, fontSize: 28, letterSpacing: -1 }}>Choose your own password</Text>
          <T muted>You signed in with a temporary password from your school. Pick a new one only you know.</T>
          <Field label="Temporary password"><Input value={pw.current} onChangeText={(v) => setPw({ ...pw, current: v })} secureTextEntry /></Field>
          <Field label="New password" hint="At least 10 characters."><Input value={pw.new} onChangeText={(v) => setPw({ ...pw, new: v })} secureTextEntry textContentType="newPassword" /></Field>
          <Field label="Confirm new password"><Input value={pw.confirm} onChangeText={(v) => setPw({ ...pw, confirm: v })} secureTextEntry textContentType="newPassword" /></Field>
          {!!err && <T style={{ color: C.rose, fontSize: 13.5 }}>{err}</T>}
          <Btn label="Save my password" full onPress={save} />
          <Btn label="Sign out" variant="ghost" full onPress={signOut} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
