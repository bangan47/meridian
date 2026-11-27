import React from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { useAuth, useMe } from "@/lib/auth";
import { MORE, ROLE_LABEL } from "@/lib/nav";
import { Avatar, Btn, Card, Chip, Screen, T, haptic } from "@/components/ui";
import { confirm } from "@/components/sheet";
import { Icon, Logo } from "@/components/icons";
import { C, F, roleTone } from "@/theme";

export function MoreScreen() {
  const { me, school, role } = useMe();
  const { signOut } = useAuth();
  return (
    <Screen largeHeader title="More" sub={school.name}>
      <Card style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <Avatar name={me.display_name} role={me.role} size={52} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ color: C.text, fontFamily: F.display, fontSize: 18 }}>{me.display_name}</Text>
          <T dim mono style={{ fontSize: 12 }}>{me.title || ROLE_LABEL[role]} · @{me.username}</T>
          <Chip label={`${ROLE_LABEL[role]} portal`} tone={roleTone(role)} />
        </View>
      </Card>
      <Card pad={6}>
        {MORE[role].map((m, i) => (
          <Pressable key={m.href} onPress={() => { haptic.tap(); router.push(m.href as any); }} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, padding: 12, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: "rgba(155,140,255,0.14)", alignItems: "center", justifyContent: "center" }}>
              <Icon name={m.icon as any} size={19} color={C.violet} />
            </View>
            <View style={{ flex: 1 }}>
              <T style={{ fontFamily: F.semibold, fontSize: 15.5 }}>{m.title}</T>
              <T dim style={{ fontSize: 12.5 }}>{m.sub}</T>
            </View>
            <Icon name="chevron" size={18} color={C.text3} />
          </Pressable>
        ))}
      </Card>
      <Card style={{ gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Logo size={24} />
          <T style={{ fontFamily: F.semibold }}>{school.name}</T>
        </View>
        <T dim style={{ fontSize: 12.5 }}>{[school.city, school.country].filter(Boolean).join(", ") || school.timezone} · {school.timezone.replace(/_/g, " ")}</T>
      </Card>
      <Btn variant="danger" icon="logout" label="Sign out" full onPress={async () => { if (await confirm("Sign out?", "You'll need your username and password to sign back in.", "Sign out", true)) await signOut(); }} />
    </Screen>
  );
}
