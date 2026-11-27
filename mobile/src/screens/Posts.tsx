import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { useApi } from "@/lib/hooks";
import * as f from "@/lib/format";
import { Btn, Card, Empty, ErrorView, Field, Input, Loading, Pills, PlusBtn, Screen, Toggle } from "@/components/ui";
import { confirm, SheetFrame, Select, useRun, useSheet, useToast } from "@/components/sheet";
import { Post, PostCard } from "@/components/rows";

export function PostsScreen({ tabRoot = true }: { tabRoot?: boolean }) {
  const { role } = useMe();
  const { refreshPulse } = useAuth();
  const { data, error, reload } = useApi<Post[]>("/api/posts");
  const toast = useToast();
  const run = useRun();
  const newPost = useNewPost();
  const [filter, setFilter] = useState<string | null>(null);
  const F: [string, string][] = [["all", "All"], ["school", "Whole school"], ["grade", "Grade"], ["class", "Class"], ["ack", role === "parent" ? "Needs my acknowledgement" : "Acknowledgements"], ["urgent", "Urgent"]];
  if (role === "student") F.splice(4, 1);
  const cur = filter ?? (role === "parent" && data?.some((p) => p.needs_my_ack) ? "ack" : "all");
  const shown = (data || []).filter((p) => cur === "all" || (cur === "ack" ? (role === "parent" ? p.needs_my_ack : p.require_ack) : cur === "urgent" ? p.urgent : p.scope === cur));
  const staff = role === "admin" || role === "teacher";
  return (
    <Screen
      largeHeader={tabRoot}
      title="Announcements"
      sub={role === "parent" ? "News from your school, grade and classes" : "School-wide, grade and class posts"}
      right={staff ? <PlusBtn label="New announcement" onPress={() => newPost({ onDone: reload })} /> : undefined}
      onRefresh={async () => { await reload(); await refreshPulse(); }}
    >
      {!tabRoot && staff && <PlusRow onPress={() => newPost({ onDone: reload })} />}
      <Pills items={F} value={cur} onChange={setFilter} />
      {error ? <ErrorView error={error} onRetry={reload} /> : !data ? <Loading /> : shown.length ? shown.map((p) => (
        <PostCard
          key={p.id}
          p={p}
          role={role}
          onAck={run(async () => { await api(`/api/posts/${p.id}/ack`, { method: "POST" }); toast("Thank you, acknowledged."); await reload(); refreshPulse(); })}
          onDelete={run(async () => {
            if (!(await confirm("Delete this announcement?", "It disappears for everyone who could see it.", "Delete", true))) return;
            await api(`/api/posts/${p.id}`, { method: "DELETE" });
            toast("Deleted");
            await reload();
          })}
        />
      )) : <Card><Empty icon="megaphone" title="Nothing here yet" /></Card>}
    </Screen>
  );
}

const PlusRow = ({ onPress }: { onPress: () => void }) => <Btn icon="plus" label="New announcement" onPress={onPress} full />;

/* ───────── new announcement sheet ───────── */
export function useNewPost() {
  const { open } = useSheet();
  return useCallback((o: { class_id?: number | null; onDone?: () => any } = {}) => open(<NewPost {...o} />), [open]);
}

function NewPost({ class_id = null, onDone }: { class_id?: number | null; onDone?: () => any }) {
  const { role } = useMe();
  const { close } = useSheet();
  const toast = useToast();
  const admin = role === "admin";
  const [classes, setClasses] = useState<{ id: number; name: string }[] | null>(null);
  const [v, setV] = useState({
    scope: (class_id || !admin ? "class" : "school") as "school" | "grade" | "class",
    grade: 0, class_id: class_id as number | null, audience: "all", title: "", body: "", urgent: false, require_ack: false, pinned: false,
  });
  useEffect(() => {
    api<{ id: number; name: string }[]>("/api/classes").then((c) => {
      setClasses(c);
      setV((x) => ({ ...x, class_id: x.class_id ?? (c[0] ? c[0].id : null) }));
    }).catch((e) => toast(e.message, true));
  }, [toast]);
  const set = (k: Partial<typeof v>) => setV({ ...v, ...k });
  const publish = async () => {
    if (!admin && classes && !classes.length) throw new Error("You don't have any classes to post to yet.");
    if (!v.title.trim()) throw new Error("Add a title.");
    if (v.scope === "class" && !v.class_id) throw new Error("Choose a class.");
    await api("/api/posts", { method: "POST", body: {
      scope: v.scope, title: v.title, body: v.body, urgent: v.urgent, require_ack: v.require_ack, pinned: v.pinned, audience: v.audience,
      grade: v.scope === "grade" ? v.grade : null, class_id: v.scope === "class" ? v.class_id : null,
    } });
    close();
    toast("Announcement published");
    onDone && onDone();
  };
  const scopes = [...(admin ? [{ value: "school" as const, label: "Whole school" }, { value: "grade" as const, label: "One grade" }] : []), { value: "class" as const, label: "One class" }];
  return (
    <SheetFrame title="New announcement" sub="Families see it on their home screen and in Announcements." actions={[{ label: "Publish", icon: "send", variant: "aurora", onPress: publish }]}>
      <Field label="Post to"><Select value={v.scope} options={scopes} onChange={(x) => set({ scope: x })} /></Field>
      {v.scope === "grade" && <Field label="Grade"><Select value={v.grade} onChange={(g) => set({ grade: g })} options={Array.from({ length: 13 }, (_, g) => ({ value: g, label: f.grade(g) }))} /></Field>}
      {v.scope === "class" && (
        <Field label="Class">{classes ? <Select value={v.class_id} onChange={(c) => set({ class_id: c })} options={classes.map((c) => ({ value: c.id as number | null, label: c.name }))} /> : <Loading />}</Field>
      )}
      {admin && <Field label="Who sees it"><Select value={v.audience} onChange={(a) => set({ audience: a })} options={[{ value: "all", label: "Families & staff" }, { value: "parents", label: "Families only" }, { value: "teachers", label: "Staff only" }]} /></Field>}
      <Field label="Title"><Input value={v.title} onChangeText={(t) => set({ title: t })} maxLength={160} placeholder="e.g. Science fair this Friday" /></Field>
      <Field label="Message"><Input value={v.body} onChangeText={(t) => set({ body: t })} multiline maxLength={10000} placeholder="Write the details families need…" style={{ minHeight: 140 }} /></Field>
      <View>
        <Toggle label="Mark as urgent" value={v.urgent} onChange={(x) => set({ urgent: x })} />
        <Toggle label="Ask families to acknowledge" sub="e.g. permission slips" value={v.require_ack} onChange={(x) => set({ require_ack: x })} />
        {admin && <Toggle label="Pin to top" value={v.pinned} onChange={(x) => set({ pinned: x })} />}
      </View>
    </SheetFrame>
  );
}
