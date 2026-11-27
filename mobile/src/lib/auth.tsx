import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { api, session } from "./api";
import type { School } from "./format";

export type Role = "admin" | "teacher" | "parent" | "student";
export type Me = {
  id: number;
  school_id: number;
  role: Role;
  username: string;
  display_name: string;
  title: string;
  email: string;
  phone: string;
  language: string;
  must_change_pw: boolean;
  school: School;
  student_id: number | null;
};

type Pulse = { unread: number; pending_acks: number };
type Ctx = {
  ready: boolean;
  me: Me | null;
  school: School | null;
  pulse: Pulse;
  signIn: (token: string) => Promise<Me>;
  signOut: () => Promise<void>;
  reloadMe: () => Promise<void>;
  refreshPulse: () => Promise<void>;
  setMustChange: (v: boolean) => void;
};

const AuthCtx = createContext<Ctx>(null as any);
export const useAuth = () => useContext(AuthCtx);
/** For screens rendered only while signed in. */
export const useMe = () => {
  const { me, school } = useContext(AuthCtx);
  return { me: me!, school: school!, role: me!.role };
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [pulse, setPulse] = useState<Pulse>({ unread: 0, pending_acks: 0 });
  const meRef = useRef<Me | null>(null);
  meRef.current = me;

  const loadMe = useCallback(async () => {
    const m = await api<Me>("/api/me");
    setMe(m);
    return m;
  }, []);

  useEffect(() => {
    session.onSignedOut(() => setMe(null));
    (async () => {
      await session.load();
      if (session.token) {
        try {
          await loadMe();
        } catch {
          /* offline or expired: the sign-in screen shows */
        }
      }
      setReady(true);
    })();
  }, [loadMe]);

  const refreshPulse = useCallback(async () => {
    if (!meRef.current) return;
    try {
      const p = await api<Pulse & { uid: number }>("/api/pulse");
      if (meRef.current && p.uid !== meRef.current.id) return void loadMe();
      setPulse({ unread: p.unread, pending_acks: p.pending_acks });
    } catch {}
  }, [loadMe]);

  // Live badges: poll while the app is in the foreground.
  useEffect(() => {
    if (!me) return;
    refreshPulse();
    let t = setInterval(refreshPulse, 10000);
    const sub = AppState.addEventListener("change", (s) => {
      clearInterval(t);
      if (s === "active") {
        refreshPulse();
        t = setInterval(refreshPulse, 10000);
      }
    });
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [me?.id, refreshPulse]);

  const value: Ctx = {
    ready,
    me,
    school: me ? me.school : null,
    pulse,
    async signIn(token) {
      await session.setToken(token);
      return loadMe();
    },
    async signOut() {
      try {
        await api("/api/logout", { method: "POST" });
      } catch {}
      await session.setToken(null);
      setMe(null);
      setPulse({ unread: 0, pending_acks: 0 });
    },
    reloadMe: async () => {
      await loadMe();
    },
    refreshPulse,
    setMustChange: (v) => setMe((m) => (m ? { ...m, must_change_pw: v } : m)),
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
