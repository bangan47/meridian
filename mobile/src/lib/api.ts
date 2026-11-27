/* Meridian API client.
 * Every request sends `X-Meridian: 1` (the server rejects mutations without it) and the
 * session token as `Authorization: Bearer …`. The web portal uses an HttpOnly cookie
 * instead; native cookie handling is unreliable, so the app asks the server for the token
 * at sign-in (`X-Meridian-Client: app`) and keeps it in the device keychain. */
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

const K_TOKEN = "meridian.token";
const K_SERVER = "meridian.server";

export const DEFAULT_SERVER =
  process.env.EXPO_PUBLIC_MERIDIAN_URL ||
  (Platform.OS === "android" ? "http://10.0.2.2:8078" : "http://localhost:8078");

let token: string | null = null;
let server = DEFAULT_SERVER;
let onSignedOut: (() => void) | null = null;

export const session = {
  async load() {
    try {
      token = await SecureStore.getItemAsync(K_TOKEN);
      server = (await SecureStore.getItemAsync(K_SERVER)) || DEFAULT_SERVER;
    } catch {
      /* keychain unavailable: stay signed out */
    }
    return { token, server };
  },
  get token() {
    return token;
  },
  get server() {
    return server;
  },
  async setToken(t: string | null) {
    token = t;
    if (t) await SecureStore.setItemAsync(K_TOKEN, t);
    else await SecureStore.deleteItemAsync(K_TOKEN);
  },
  async setServer(url: string) {
    server = normalizeServer(url) || DEFAULT_SERVER;
    await SecureStore.setItemAsync(K_SERVER, server);
  },
  onSignedOut(fn: () => void) {
    onSignedOut = fn;
  },
};

export function normalizeServer(url: string) {
  let u = url.trim().replace(/\/+$/, "");
  if (u && !/^https?:\/\//i.test(u)) u = "http://" + u;
  return u;
}

export class ApiError extends Error {
  status: number;
  constructor(msg: string, status: number) {
    super(msg);
    this.status = status;
  }
}

type Opts = { method?: string; body?: unknown; timeout?: number };

export async function api<T = any>(path: string, { method = "GET", body, timeout = 15000 }: Opts = {}): Promise<T> {
  const headers: Record<string, string> = { "X-Meridian": "1", "X-Meridian-Client": "app", Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  let res: Response;
  try {
    res = await fetch(server + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "omit", // the bearer token is the session; don't mix in native cookies
      signal: ctrl.signal,
    });
  } catch {
    throw new ApiError(`Can't reach the Meridian server at ${server}. Check that it's running and the address is right.`, 0);
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401 && !path.startsWith("/api/login") && !path.startsWith("/api/me/password")) {
    await session.setToken(null);
    onSignedOut && onSignedOut();
    throw new ApiError("Signed out", 401);
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) {
    let msg = data && data.detail;
    if (Array.isArray(msg)) msg = msg.map((d: any) => (d.loc ? d.loc[d.loc.length - 1] + ": " : "") + d.msg).join(", ");
    throw new ApiError(msg || "Something went wrong. Please try again.", res.status);
  }
  return data as T;
}
