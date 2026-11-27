import React, { useState } from "react";
import { Text, View } from "react-native";
import { router, Stack } from "expo-router";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { useApi } from "@/lib/hooks";
import * as f from "@/lib/format";
import { Avatar, Btn, Card, CardHead, Chip, Chips, Divider, Empty, ErrorView, Loading, Note, Pills, Row, Ring, Screen, T, s } from "@/components/ui";
import { Kid, KidCard, Task, TaskRow } from "@/components/rows";
import { useCompose } from "./Messages";
import { useAdminForms } from "./Admin";
import { C, F, scoreColor } from "@/theme";

/* ───────── parent: my children ───────── */
export function ChildrenScreen() {
  const { data, error, reload } = useApi<Kid[]>("/api/children");
  return (
    <Screen largeHeader title="My children" sub="Progress, attendance and teachers for each child" onRefresh={reload}>
      {error ? <ErrorView error={error} onRetry={reload} /> : !data ? <Loading /> : data.length ? data.map((k, i) => <KidCard key={k.id} k={k} i={i} />)
        : <Card><Empty icon="child" title="No children linked yet" text="Ask your school office to link your children to your account." /></Card>}
    </Screen>
  );
}

/* ───────── student profile (parents, staff; students see their own as "My grades") ───────── */
type Profile = Omit<Kid, "classes"> & {
  first_name: string; last_name: string; student_no: string; notes?: string;
  classes: ({ id: number; name: string; average: number | null; teacher_id: number | null; teacher_name: string | null;  room: string; teacher_language: string; assignments: (Task & { updated_at: string })[] })[];
  guardians?: { id: number; name: string; email: string; phone: string; language: string; relation: string; last_login: string | null }[];
  account?: { id: number; username: string; active: number; last_login: string | null } | null;
};

const STATUS_COL: Record<string, string> = { present: C.green, tardy: C.amber, absent: C.rose, excused: C.violet };

export function StudentScreen({ id, tabRoot = false }: { id: number; tabRoot?: boolean }) {
  const { me, role } = useMe();
  const { data: st, error, reload } = useApi<Profile>(`/api/students/${id}`);
  const compose = useCompose();
  const forms = useAdminForms(reload);
  const staff = role === "admin" || role === "teacher";
  const title = role === "student" ? "My grades" : st ? st.name : "";
  const head = !tabRoot && <Stack.Screen options={{ title }} />;
  if (error) return <Screen largeHeader={tabRoot} title={title}>{head}<ErrorView error={error} onRetry={reload} /></Screen>;
  if (!st) return <>{head}<Loading /></>;
  const att = st.attendance;
  const counts = { absent: 0, tardy: 0, excused: 0 } as Record<string, number>;
  att.forEach((a) => { if (counts[a.status] != null) counts[a.status]++; });
  return (
    <Screen largeHeader={tabRoot} title={title} sub={`${f.grade(st.grade)}${st.student_no ? " · " + st.student_no : ""}`} onRefresh={reload}>
      {head}
      <Card style={{ gap: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <Avatar name={st.name} role="student" size={60} />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={{ color: C.text, fontFamily: F.displayBold, fontSize: 22, letterSpacing: -0.6 }}>{st.name}</Text>
            <Chips>
              <Chip label={f.grade(st.grade)} tone="violet" />
              {!!st.student_no && <Chip label={st.student_no} />}
              <Chip label={f.plural(st.classes.length, "class", "classes")} />
            </Chips>
          </View>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-around" }}>
          <Ring value={st.average} label="Average" />
          <Ring value={st.attendance_rate} label="Attendance · 30d" colors={[C.lime, C.cyan]} />
        </View>
        {(staff && !!st.guardians?.length) || role === "admin" ? (
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {staff && !!st.guardians?.length && <Btn small icon="chat" label="Message family" onPress={() => compose({ to: st.guardians!.map((g) => g.id), student_id: st.id, subject: `${st.first_name} · ` })} />}
            {role === "admin" && <Btn small variant="ghost" icon="edit" label="Edit" onPress={async () => { const all = await api<any[]>("/api/admin/students"); forms.student(all.find((x) => x.id === st.id)); }} />}
          </View>
        ) : null}
      </Card>

      {st.classes.length ? st.classes.map((c) => (
        <Card key={c.id} style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Avatar name={c.teacher_name || "?"} role="teacher" />
            <View style={{ flex: 1 }}>
              <T style={{ fontFamily: F.semibold, fontSize: 16 }}>{c.name}</T>
              <T muted style={{ fontSize: 12.5 }}>{c.teacher_name || "No teacher yet"}{c.teacher_language && c.teacher_language !== me.language ? " · speaks " + c.teacher_language : ""}{c.room ? " · Room " + c.room : ""}</T>
            </View>
            <Text style={{ color: scoreColor(c.average), fontFamily: F.displayBold, fontSize: 22 }}>{f.pct(c.average)}</Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {(role === "parent" || role === "student") && c.teacher_id && <Btn small variant="soft" icon="chat" label="Message" onPress={() => compose({ to: [c.teacher_id!], student_id: st.id, subject: `${c.name} · ${st.first_name}` })} />}
            {staff && <Btn small variant="ghost" label="Open class" onPress={() => router.push(`/class/${c.id}`)} />}
          </View>
          {c.assignments.length ? c.assignments.map((a, i) => {
            const p = f.pctOf(a.score, a.max_points);
            return (
              <View key={a.id}>
                {i > 0 && <Divider />}
                <View style={{ flexDirection: "row", gap: 10, paddingVertical: 9, alignItems: "center" }}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <T style={{ fontFamily: F.semibold, fontSize: 14.5 }}>{a.title}</T>
                    <T dim style={{ fontSize: 12 }}>{a.category} · {a.due_date ? f.day(a.due_date) : "No due date"}</T>
                    {!!a.comment && <T muted style={{ fontSize: 12.5, fontStyle: "italic" }}>“{a.comment}”</T>}
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={{ color: scoreColor(p), fontFamily: F.displayBold, fontSize: 17 }}>{p == null ? "—" : Math.round(p) + "%"}</Text>
                    <T dim mono style={{ fontSize: 11 }}>{a.score == null ? "" : `${+a.score}/${+a.max_points}`}</T>
                  </View>
                </View>
              </View>
            );
          }) : <Empty icon="book" title="No assignments yet" />}
        </Card>
      )) : <Card><Empty icon="book" title="Not enrolled in any classes yet" /></Card>}

      <Card style={{ gap: 12 }}>
        <CardHead title="Attendance" icon="check" />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
          {att.length ? att.slice(0, 60).reverse().map((a, i) => <View key={i} style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: STATUS_COL[a.status] || C.text3 }} />) : <T muted>No records yet.</T>}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          {[["Present", C.green, ""], ["Late", C.amber, counts.tardy], ["Absent", C.rose, counts.absent], ["Excused", C.violet, counts.excused]].map(([l, c, n]) => (
            <View key={l as string} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: c as string }} />
              <T muted style={{ fontSize: 12 }}>{l}{n !== "" ? ` · ${n}` : ""}</T>
            </View>
          ))}
        </View>
        {att.filter((a) => a.status !== "present").slice(0, 8).map((a, i) => (
          <Row key={i} left={<Chip label={a.status === "tardy" ? "Late" : a.status[0].toUpperCase() + a.status.slice(1)} tone={a.status === "absent" ? "rose" : a.status === "tardy" ? "amber" : "violet"} style={{ width: 74 }} />} title={f.day(a.day)} sub={a.class_name + (a.note ? " · " + a.note : "")} />
        ))}
      </Card>

      {staff && (
        <Card style={{ gap: 4 }}>
          <CardHead title="Family & logins" icon="users" />
          {st.account && (
            <Row left={<Avatar name={st.name} role="student" />} title={`${st.first_name}'s student login`}
              sub={`@${st.account.username} · ${st.account.active ? (st.account.last_login ? "last seen " + f.ago(st.account.last_login) : "hasn't signed in yet") : "switched off"}`}
              right={st.account.active ? <Btn small variant="soft" icon="chat" label="Message" onPress={() => compose({ to: [st.account!.id], student_id: st.id, subject: `${st.first_name} · ` })} /> : null} />
          )}
          {(st.guardians || []).length ? st.guardians!.map((g) => (
            <Row key={g.id} left={<Avatar name={g.name} role="parent" />} title={g.name} sub={`${g.relation} · ${g.email || "no email"}${g.phone ? " · " + g.phone : ""}`} right={g.language ? <Chip label={g.language} icon="lang" /> : null} />
          )) : <Empty icon="users" title="No family linked" text={role === "admin" ? "Add a parent login from People." : ""} />}
          {!!st.notes && <Note icon="alert">{st.notes}</Note>}
        </Card>
      )}
    </Screen>
  );
}

export function GradesScreen() {
  const { me } = useMe();
  if (!me.student_id) return <Screen largeHeader title="My grades"><Card><Empty icon="chart" title="Your login isn't linked to a student record" text="Ask your school office to fix this." /></Card></Screen>;
  return <StudentScreen id={me.student_id} tabRoot />;
}

/* ───────── student planner ───────── */
export function PlannerScreen() {
  const { data, error, reload } = useApi<Task[]>("/api/planner");
  const [tab, setTab] = useState<"upcoming" | "awaiting" | "graded" | "all">("upcoming");
  const [cls, setCls] = useState<string>("all");
  const rows = data || [];
  const classes = [...new Map(rows.map((r) => [r.class_id, r.class_name])).entries()];
  const inCls = (r: Task) => cls === "all" || r.class_id === +cls;
  let list = rows.filter((r) => (tab === "all" || r.status === tab) && inCls(r));
  if (tab === "graded") list = list.slice().reverse();
  const groups: [string, Task[]][] = [];
  list.forEach((a) => {
    let g = "Earlier";
    if (a.status === "upcoming") { const n = a.due_date ? f.daysUntil(a.due_date) : 99; g = n <= 7 ? "This week" : n <= 14 ? "Next week" : "Later"; }
    else if (a.due_date) g = f.parse(a.due_date)!.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const x = groups.find((y) => y[0] === g);
    x ? x[1].push(a) : groups.push([g, [a]]);
  });
  const T4: ["upcoming" | "awaiting" | "graded" | "all", string][] = [["upcoming", "To do"], ["awaiting", "Waiting for grade"], ["graded", "Graded"], ["all", "All"]];
  return (
    <Screen largeHeader title="Assignments" sub="Everything you've been set, across every class" onRefresh={reload}>
      <Pills items={T4.map(([k, l]) => [k, l, rows.filter((r) => (k === "all" || r.status === k) && inCls(r)).length] as [typeof k, string, number])} value={tab} onChange={setTab} />
      {classes.length > 1 && <Pills items={[["all", "All classes"], ...classes.map(([id, n]) => [String(id), n] as [string, string])]} value={cls} onChange={setCls} />}
      {error ? <ErrorView error={error} onRetry={reload} /> : !data ? <Loading /> : groups.length ? groups.map(([g, items]) => (
        <Card key={g}>
          <CardHead title={g} right={<T dim mono style={{ fontSize: 11 }}>{f.plural(items.length, "ITEM", "ITEMS")}</T>} />
          {items.map((a, i) => <View key={a.id}>{i > 0 && <Divider />}<TaskRow a={a} /></View>)}
        </Card>
      )) : <Card><Empty icon="check" title={tab === "upcoming" ? "Nothing to do. Nice work!" : "Nothing here yet"} /></Card>}
    </Screen>
  );
}
