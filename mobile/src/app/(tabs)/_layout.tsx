import React from "react";
import { Platform, View } from "react-native";
import { Redirect, Tabs } from "expo-router";
import { useAuth } from "@/lib/auth";
import { TABS } from "@/lib/nav";
import { Icon } from "@/components/icons";
import { haptic } from "@/components/ui";
import { ForcePassword } from "@/screens/Account";
import { C, F } from "@/theme";

const ALL = ["home", "messages", "children", "classes", "posts", "planner", "grades", "people", "students", "more"];

export default function TabsLayout() {
  const { me, pulse } = useAuth();
  if (!me) return <Redirect href="/login" />;
  if (me.must_change_pw) return <ForcePassword />; // signed in with a temporary password: nothing else until it's changed
  const tabs = TABS[me.role];
  const shown = new Set(tabs.map((t) => t.name));
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Tabs
        screenListeners={{ tabPress: () => haptic.tap() }}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: C.bg },
          tabBarActiveTintColor: C.text,
          tabBarInactiveTintColor: C.text3,
          tabBarStyle: { backgroundColor: "#080a12", borderTopColor: C.line, borderTopWidth: 1, height: Platform.OS === "ios" ? 86 : 66, paddingTop: 6 },
          tabBarLabelStyle: { fontFamily: F.medium, fontSize: 10.5 },
          tabBarBadgeStyle: { backgroundColor: C.pink, color: C.bg, fontFamily: F.bold, fontSize: 10.5 },
        }}
      >
        {ALL.map((name) => {
          const t = tabs.find((x) => x.name === name);
          const badge = name === "messages" ? pulse.unread : name === "posts" && me.role === "parent" ? pulse.pending_acks : 0;
          return (
            <Tabs.Screen
              key={name}
              name={name}
              options={{
                href: shown.has(name) ? undefined : null,
                title: t ? t.title : name,
                tabBarBadge: badge ? badge : undefined,
                tabBarIcon: ({ color, focused }) => (
                  <View style={{ alignItems: "center" }}>
                    <Icon name={(t ? t.icon : "home") as any} size={23} color={focused ? C.text : (color as string)} width={focused ? 2.1 : 1.8} />
                    {focused && <View style={{ position: "absolute", bottom: -8, width: 4, height: 4, borderRadius: 2, backgroundColor: C.lime }} />}
                  </View>
                ),
              }}
            />
          );
        })}
      </Tabs>
    </View>
  );
}
