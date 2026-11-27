import React, { useEffect } from "react";
import { View } from "react-native";
import { Stack, router, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from "@expo-google-fonts/inter";
import { InterTight_600SemiBold, InterTight_700Bold } from "@expo-google-fonts/inter-tight";
import { InstrumentSerif_400Regular_Italic } from "@expo-google-fonts/instrument-serif";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono";
import { AuthProvider, useAuth } from "@/lib/auth";
import { SheetHost, ToastProvider } from "@/components/sheet";
import { C, F } from "@/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

function Root() {
  const { ready, me } = useAuth();
  const [fontsLoaded] = useFonts({
    Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold,
    InterTight_600SemiBold, InterTight_700Bold, InstrumentSerif_400Regular_Italic, JetBrainsMono_500Medium,
  });
  const go = ready && fontsLoaded;
  const segments = useSegments();
  useEffect(() => {
    if (go) SplashScreen.hideAsync().catch(() => {});
  }, [go]);
  // Signed out (401 or sign-out button) anywhere in the app → back to sign-in.
  useEffect(() => {
    if (go && !me && segments[0] !== "login" && segments.length > 0) router.replace("/login");
  }, [go, me, segments]);
  if (!go) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: C.bg },
        headerTintColor: C.text,
        headerTitleStyle: { fontFamily: F.display, fontSize: 17 },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: C.bg },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="login" options={{ headerShown: false, animation: "fade" }} />
      <Stack.Protected guard={!!me} redirectTo="/login">
      <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: "fade" }} />
      <Stack.Screen name="thread/[id]" options={{ title: "" }} />
      <Stack.Screen name="student/[id]" options={{ title: "" }} />
      <Stack.Screen name="class/[id]" options={{ title: "" }} />
      <Stack.Screen name="calendar" options={{ title: "Calendar" }} />
      <Stack.Screen name="conferences" options={{ title: "Conferences" }} />
      <Stack.Screen name="account" options={{ title: "Account" }} />
      <Stack.Screen name="school" options={{ title: "School settings" }} />
      <Stack.Screen name="announcements" options={{ title: "Announcements" }} />
      <Stack.Screen name="all-classes" options={{ title: "Classes" }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function Layout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <AuthProvider>
        <ToastProvider>
          <SheetHost>
            <Root />
          </SheetHost>
        </ToastProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
