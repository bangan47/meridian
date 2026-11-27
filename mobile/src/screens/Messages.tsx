import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { router, Stack, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { useApi } from "@/lib/hooks";
import * as f from "@/lib/format";
import { ROLE_LABEL } from "@/lib/nav";
import { Avatar, Btn, Card, CheckRow, Chip, Chips, Empty, ErrorView, Field, haptic, Input, Loading, Note, PlusBtn, RoleChip, Screen, SearchBox, T } from "@/components/ui";
import { Rich, SheetFrame, Select, useInterval, useSheet, useToast } from "@/components/sheet";
import { Thread, ThreadRow } from "@/components/rows";
import { Icon } from "@/components/icons";
import { C, F } from "@/theme";

/* ───────── list ───────── */
export function MessagesScreen() {
  const { me } = useMe();
  const { refreshPulse } = useAuth();
  const { data, error, reload } = useApi<Thread[]>("/api/threads");
  const [q, setQ] = useState("");
  const compose = useCompose();
  useInterval(reload, 15000);
  const shown = useMemo(() => {
    if (!data) return [];
    const s = q.toLowerCase();
    return data.filter((t) => (t.subject + " " + t.members.map((m) => m.name).join(" ") + " " + (t.last ? t.last.body : "")).toLowerCase().includes(s));
  }, [data, q]);
  return (
    <Screen
      largeHeader
      title="Messages"
      sub="Every conversation with your school community"
      right={<PlusBtn label="New message" icon="edit" onPress={() => compose()} />}
      onRefresh={async () => { await reload(); await refreshPulse(); }}
    >
      <SearchBox value={q} onChange={setQ} placeholder="Search conversations" />
      {error ? <ErrorView error={error} onRetry={reload} /> : !data ? <Loading /> : (
        <Card pad={0} style={{ paddingHorizontal: 14 }}>
          {shown.length ? shown.map((t, i) => (
            <View key={t.id} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}><ThreadRow t={t} meId={me.id} /></View>
          )) : (
            <Empty icon="chat" title={q ? "No matches" : "No conversations yet"} text={q ? "" : `Start one with ${me.role === "parent" ? "any of your children's teachers" : me.role === "teacher" ? "families in your classes or colleagues" : me.role === "student" ? "any of your teachers" : "anyone in your school"}.`}>
              {!q && <Btn small label="New message" icon="plus" onPress={() => compose()} style={{ marginTop: 8 }} />}
            </Empty>
          )}
        </Card>
      )}
    </Screen>
  );
}

/* ───────── conversation ───────── */
type Msg = { id: number; body: string; created_at: string; sender_id: number; sender_name: string; sender_role: string };
type ThreadData = { thread: { id: number; subject: string }; messages: Msg[]; members: (Thread["members"][0] & { last_read_at: string })[]; student: { id: number; name: string; grade: number } | null };

type Item = { k: string; type: "day"; label: string } | { k: string; type: "msg"; m: Msg; mine: boolean; cont: boolean } | { k: string; type: "seen"; label: string; seen: boolean };

export function ThreadScreen({ id }: { id: number }) {
  const { me, school } = useMe();
  const { refreshPulse } = useAuth();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<ThreadData | null>(null);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [focused, setFocused] = useState(true);
  const msgsRef = useRef<Msg[]>([]);
  const listRef = useRef<FlatList<Item>>(null);

  const load = useCallback(async () => {
    try {
      const d = await api<ThreadData>(`/api/threads/${id}`);
      msgsRef.current = d.messages;
      setData(d);
      refreshPulse();
    } catch (e: any) {
      setError(e.message);
    }
  }, [id, refreshPulse]);
  const refresh = useCallback(async () => {
    if (!msgsRef.current) return;
    const after = msgsRef.current.length ? msgsRef.current[msgsRef.current.length - 1].id : 0;
    const upd = await api<ThreadData>(`/api/threads/${id}?after=${after}`);
    if (upd.messages.length) {
      msgsRef.current = msgsRef.current.concat(upd.messages.filter((m) => !msgsRef.current.some((x) => x.id === m.id)));
      if (upd.messages.some((m) => m.sender_id !== me.id)) haptic.tap();
    }
    setData((d) => (d ? { ...d, members: upd.members, messages: msgsRef.current } : d));
  }, [id, me.id]);

  useEffect(() => { load(); }, [load]);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  useInterval(() => { refresh().catch(() => {}); }, data && focused ? 4000 : null);

  const others = data ? data.members.filter((m) => m.id !== me.id) : [];
  const items = useMemo<Item[]>(() => {
    if (!data) return [];
    const out: Item[] = [];
    let lastDay = "", prev: Msg | null = null;
    for (const m of data.messages) {
      const d = f.parse(m.created_at)!;
      const dk = d.toDateString();
      if (dk !== lastDay) { out.push({ k: "d" + dk, type: "day", label: f.longDay(m.created_at) }); lastDay = dk; prev = null; }
      const cont = !!prev && prev.sender_id === m.sender_id && +d - +f.parse(prev.created_at)! < 6 * 60000;
      out.push({ k: "m" + m.id, type: "msg", m, mine: m.sender_id === me.id, cont });
      prev = m;
    }
    const last = data.messages[data.messages.length - 1];
    if (last && last.sender_id === me.id) {
      const seen = data.members.filter((x) => x.id !== me.id && x.last_read_at >= last.created_at);
      out.push({ k: "seen", type: "seen", seen: seen.length > 0, label: seen.length ? `Seen by ${seen.map((x) => f.firstName(x.name)).join(", ")}` : "Delivered" });
    }
    return out.reverse(); // inverted list
  }, [data, me.id]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setText("");
    haptic.light();
    try {
      await api(`/api/threads/${id}/messages`, { method: "POST", body: { body } });
      await refresh();
      haptic.success();
    } catch (e: any) {
      setText(body);
      toast(e.message, true);
    } finally {
      setSending(false);
    }
  };

  const header = <Stack.Screen options={{ title: data ? data.thread.subject : "" }} />;
  if (error) return <Screen>{header}<ErrorView error={error} onRetry={load} /></Screen>;
  if (!data) return <>{header}<Loading /></>;
  const studentHint = me.role === "student" && others.some((m) => m.role === "parent");
  const quiet = f.inQuietHours(school);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {header}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? insets.top + 44 : 0} style={{ flex: 1 }}>
        <View style={{ paddingHorizontal: 14, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: C.line }}>
          <Chips>
            {data.student && (
              <Pressable onPress={() => router.push(`/student/${data.student!.id}`)}>
                <Chip label={`${data.student.name} · ${f.grade(data.student.grade)}`} tone="violet" icon="child" />
              </Pressable>
            )}
            {others.map((m) => (
              <React.Fragment key={m.id}>
                <Chip label={`${m.name} · ${ROLE_LABEL[m.role]}`} />
                {!!m.language && m.language !== me.language && <Chip label={`Prefers ${m.language}`} tone="cyan" icon="lang" />}
              </React.Fragment>
            ))}
          </Chips>
        </View>
        <FlatList
          ref={listRef}
          inverted
          data={items}
          keyExtractor={(x) => x.k}
          contentContainerStyle={{ padding: 14, gap: 4 }}
          keyboardDismissMode="interactive"
          renderItem={({ item }) => {
            if (item.type === "day") return <Text style={{ alignSelf: "center", color: C.text3, fontFamily: F.mono, fontSize: 10.5, letterSpacing: 1.2, textTransform: "uppercase", marginVertical: 12 }}>{item.label}</Text>;
            if (item.type === "seen") return (
              <View style={{ alignSelf: "flex-end", flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
                {item.seen && <Icon name="check" size={12} color={C.lime} />}
                <T dim style={{ fontSize: 11.5 }}>{item.label}</T>
              </View>
            );
            const { m, mine, cont } = item;
            return (
              <View style={{ flexDirection: mine ? "row-reverse" : "row", alignItems: "flex-end", gap: 8, marginTop: cont ? 1 : 10 }}>
                {!mine && <View style={{ width: 30 }}>{!cont && <Avatar name={m.sender_name || "?"} role={m.sender_role} size={30} />}</View>}
                <View style={{ maxWidth: "80%", gap: 3, alignItems: mine ? "flex-end" : "flex-start" }}>
                  {!mine && !cont && others.length > 1 && <T dim style={{ fontSize: 11.5, marginLeft: 4 }}>{m.sender_name}</T>}
                  <View style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, borderBottomRightRadius: mine ? 6 : 20, borderBottomLeftRadius: mine ? 20 : 6, backgroundColor: mine ? "#2a2456" : C.panel2, borderWidth: 1, borderColor: mine ? "rgba(155,140,255,0.45)" : C.line }}>
                    <Rich body={m.body} />
                  </View>
                  <T dim style={{ fontSize: 10.5, fontFamily: F.mono, marginHorizontal: 4 }}>{f.time(m.created_at)}</T>
                </View>
              </View>
            );
          }}
        />
        <View style={{ borderTopWidth: 1, borderTopColor: C.line, backgroundColor: "#080a12", paddingHorizontal: 12, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 10), gap: 8 }}>
          {studentHint && <Hint icon="users" text="Your family is included in this conversation." />}
          {quiet && <Hint icon="bell" text={`It's quiet hours at ${school.name} (${school.quiet_start}–${school.quiet_end}). Your message will be waiting; replies may come in the morning.`} />}
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Write a message…"
              placeholderTextColor={C.text3}
              multiline
              maxLength={8000}
              keyboardAppearance="dark"
              style={{ flex: 1, minHeight: 44, maxHeight: 140, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: C.line2, color: C.text, fontFamily: F.sans, fontSize: 16, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11 }}
            />
            <PlusBtn label="Send" icon="send" onPress={send} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const Hint = ({ icon, text }: { icon: any; text: string }) => (
  <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
    <Icon name={icon} size={14} color={C.violet} />
    <T muted style={{ flex: 1, fontSize: 12.5, lineHeight: 17 }}>{text}</T>
  </View>
);

/* ───────── composer ───────── */
type Contact = { id: number; name: string; role: string; title: string; language: string; detail: string };
type Opts = { to?: number[]; student_id?: number | null; subject?: string; body?: string };

export function useCompose() {
  const { open } = useSheet();
  return useCallback((o: Opts = {}) => open(<Compose {...o} />), [open]);
}

function Compose({ to = [], student_id = null, subject: subj0 = "", body: body0 = "" }: Opts) {
  const { me, school, role } = useMe();
  const { close } = useSheet();
  const toast = useToast();
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [students, setStudents] = useState<{ id: number; name: string; grade: number }[]>([]);
  const [picked, setPicked] = useState<Set<number>>(new Set(to));
  const [q, setQ] = useState("");
  const [subject, setSubject] = useState(subj0);
  const [body, setBody] = useState(body0);
  const [sid, setSid] = useState<number | null>(student_id);
  useEffect(() => {
    Promise.all([api<Contact[]>("/api/contacts"), api("/api/students")]).then(([c, s]) => { setContacts(c); setStudents(s); }).catch((e) => toast(e.message, true));
  }, [toast]);
  const shown = (contacts || []).filter((c) => (c.name + " " + c.detail + " " + c.role).toLowerCase().includes(q.toLowerCase()));
  const pickedList = (contacts || []).filter((c) => picked.has(c.id));
  const send = async () => {
    const ids = [...picked];
    if (!ids.length) throw new Error("Choose at least one person.");
    if (!subject.trim()) throw new Error("Add a subject.");
    if (!body.trim()) throw new Error("Write a message.");
    const r = await api<{ id: number }>("/api/threads", { method: "POST", body: { recipient_ids: ids, subject: subject.trim(), body: body.trim(), student_id: sid } });
    close();
    toast("Message sent");
    router.push(`/thread/${r.id}`);
  };
  return (
    <SheetFrame
      title="New message"
      sub={role === "parent" ? "Write to any of your children's teachers or the school office." : role === "student" ? "Write to any of your teachers or the school office." : "Choose who should be part of this conversation."}
      actions={[{ label: "Send", icon: "send", variant: "aurora", onPress: send }]}
    >
      <Field label={`To${picked.size ? ` · ${picked.size} selected` : ""}`}>
        {pickedList.length > 0 && (
          <Chips>
            {pickedList.map((c) => (
              <Pressable key={c.id} onPress={() => { const n = new Set(picked); n.delete(c.id); setPicked(n); }}>
                <Chip label={`${c.name}  ✕`} tone="violet" />
              </Pressable>
            ))}
          </Chips>
        )}
        <SearchBox value={q} onChange={setQ} placeholder="Search by name, class or child" />
        <View style={{ maxHeight: 260, borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 10 }}>
          {!contacts ? <Loading /> : (
            <ScrollList>
              {shown.length ? shown.map((c) => (
                <CheckRow key={c.id} checked={picked.has(c.id)} onPress={() => { const n = new Set(picked); n.has(c.id) ? n.delete(c.id) : n.add(c.id); setPicked(n); }}>
                  <Avatar name={c.name} role={c.role} size={32} />
                  <View style={{ flex: 1 }}>
                    <T style={{ fontFamily: F.semibold, fontSize: 14.5 }} numberOfLines={1}>{c.name}</T>
                    <T dim style={{ fontSize: 12 }} numberOfLines={1}>{c.detail || c.title}</T>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 3 }}>
                    <RoleChip role={c.role} />
                    {c.language !== me.language && <Chip label={c.language} icon="lang" />}
                  </View>
                </CheckRow>
              )) : <Empty icon="users" title="No one to message yet" />}
            </ScrollList>
          )}
        </View>
      </Field>
      <Field label="Subject"><Input value={subject} onChangeText={setSubject} maxLength={140} placeholder="e.g. Question about homework" /></Field>
      {role !== "student" && (
        <Field label="About a student (optional)">
          <Select value={sid} onChange={setSid} searchable options={[{ value: null, label: "—" }, ...students.map((s) => ({ value: s.id as number | null, label: s.name, sub: f.grade(s.grade) }))]} />
        </Field>
      )}
      <Field label="Message"><Input value={body} onChangeText={setBody} multiline maxLength={8000} placeholder="Write your message…" style={{ minHeight: 130 }} /></Field>
      {!!school.copy_guardians && (role === "student" ? <Note icon="users">Your family is automatically included in conversations with school staff.</Note>
        : role !== "parent" ? <T dim style={{ fontSize: 12.5 }}>If you include a student (grades 6–12), their family is added to the conversation automatically.</T> : null)}
      {f.inQuietHours(school) && <Note icon="bell">It's quiet hours at school ({school.quiet_start}–{school.quiet_end}). You can still send, but replies may come in the morning.</Note>}
    </SheetFrame>
  );
}

const ScrollList = ({ children }: { children: React.ReactNode }) => <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">{children}</ScrollView>;
