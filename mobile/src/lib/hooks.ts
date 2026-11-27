import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { api } from "./api";

/** Load an endpoint; refetches when the screen regains focus. */
export function useApi<T>(path: string | null, { focus = true }: { focus?: boolean } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const first = useRef(true);
  const pathRef = useRef(path);
  pathRef.current = path;

  const reload = useCallback(async () => {
    if (!pathRef.current) return;
    try {
      const d = await api<T>(pathRef.current);
      setData(d);
      setError("");
    } catch (e: any) {
      if (e?.message !== "Signed out") setError(e?.message || "Couldn't load.");
    }
  }, []);

  useEffect(() => {
    setData(null);
    reload();
  }, [path, reload]);

  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      if (focus) reload();
    }, [focus, reload])
  );
  return { data, error, reload, setData };
}
