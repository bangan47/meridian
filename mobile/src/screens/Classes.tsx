import React, { useCallback, useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { router, Stack } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { useApi } from "@/lib/hooks";
import * as f from "@/lib/format";
import { STUDENT_MIN_GRADE } from "@/lib/nav";
import { Avatar, Btn, Card, CardHead, Chip, Chips, Divider, Empty, ErrorView, Field, haptic, IconBtn, Input, Label, Loading, Pills, PlusBtn, Row, Screen, T, Toggle, s } from "@/components/ui";
import { confirm, DateField, SheetFrame, Select, useRun, useSheet, useToast } from "@/components/sheet";
import { Ev, EventRow, Post, PostCard } from "@/components/rows";
import { useCompose } from "./Messages";
import { useNewPost } from "./Posts";
import { useEventForm } from "./Calendar";
import { useAdminForms } from "./Admin";
import { Icon } from "@/components/icons";
import { C, F, scoreColor } from "@/theme";

type ClassSum = { id: number; name: string; subject: string; grade: number; room: string; schedule: string; teacher_id: number | null; teacher_name: string | null; student_count: number; attendance_taken_today: boolean };

export function ClassesScreen({ tabRoot = true }: { tabRoot?: boolean }) {
  const { role } = useMe();
  const { data, error, reload } = useApi<ClassSum[]>("/api/classes");
  const newPost = useNewPost();
  const forms = useAdminForms(reload);
  const admin = role === "admin";
  return (
    <Screen
      largeHeader={tabRoot}
      title={admin ? "Classes" : "My classes"}
      sub={data ? f.plural(data.length, "class", "classes") : ""}
      right={admin ? <PlusBtn label="New class" onPress={() => forms.klass()} /> : <PlusBtn label="Post to a class" icon="megaphone" onPress={() => newPost({ onDone: reload })} />}
      onRefresh={reload}
    >
      {!tabRoot && admin && <Btn icon="plus" label="New class" full onPress={() => forms.klass()} />}
      {error ? <ErrorView error={error} onRetry={reload} /> : !data ? <Loading /> : data.length ? data.map((c) => (
        <Pressable key={c.id} onPress={() => router.push(`/class/${c.id}`)} style={({ pressed }) => [s.card, { padding: 16, gap: 10, opacity: pressed ? 0.8 : 1 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <GradeBadge g={c.grade} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.text, fontFamily: F.display, fontSize: 17 }}>{c.name}</Text>
              <T muted style={{ fontSize: 12.5 }}>{c.subject || ""}{c.room ? " · Room " + c.room : ""}</T>
            </View>
            {admin ? <IconBtn icon="edit" label="Edit class" onPress={() => forms.klass(c)} /> : <Icon name="chevron" size={18} color={C.text3} />}
          </View>
          <T dim style={{ fontSize: 12.5 }}>{c.schedule || "No schedule set"}</T>
          <Chips>
            <Chip label={c.teacher_name || "No teacher"} icon="user" />
            <Chip label={`${c.student_count} students`} />
            {c.attendance_taken_today && <Chip label="Today" tone="lime" icon="check" />}
          </Chips>
        </Pressable>
      )) : (
        <Card><Empty icon="book" title="No classes yet" text={admin ? "Create your first class and assign a teacher." : "Your administrator will assign your classes."}>
          {admin && <Btn small icon="plus" label="New class" onPress={() => forms.klass()} style={{ marginTop: 8 }} />}
        </Empty></Card>
      )}
    </Screen>
  );
}

const GradeBadge = ({ g, size = 46 }: { g: number; size?: number }) => {
  return (
    <LinearGradient colors={["#5de4ff", "#9b8cff", "#ff7ad9"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: size * 0.3, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: C.bg, fontFamily: F.displayBold, fontSize: size * 0.4 }}>{f.gradeShort(g)}</Text>
    </LinearGradient>
  );
};

/* ───────── class detail ───────── */
type Stu = { id: number; name: string; first_name: string; grade: number; student_no: string; average: number | null; attendance_rate: number | null;
  guardians?: { id: number; name: string; language: string; last_login: string | null }[]; account?: { id: number; username: string; active: number; last_login: string | null } | null };
type Assignment = { id: number; title: string; category: string; due_date: string; max_points: number; description: string };
type Grade = { assignment_id: number; student_id: number; score: number | null; comment: string };
type Detail = { class: ClassSum; students: Stu[]; assignments: Assignment[]; grades: Grade[]; posts: Post[]; events: Ev[]; can_edit: boolean };
type Tab = "roster" | "gradebook" | "attendance" | "posts";

export function ClassDetailScreen({ id, initialTab }: { id: number; initialTab?: string }) {
  const { data: d, error, reload } = useApi<Detail>(`/api/classes/${id}`);
  const [tab, setTab] = useState<Tab>((["roster", "gradebook", "attendance", "posts"].includes(initialTab || "") ? initialTab : "roster") as Tab);
  const compose = useCompose();
  const newPost = useNewPost();
  const toast = useToast();
  const head = <Stack.Screen options={{ title: d ? d.class.name : "" }} />;
  if (error) return <Screen>{head}<ErrorView error={error} onRetry={reload} /></Screen>;
  if (!d) return <>{head}<Loading /></>;
  const c = d.class;
  const guardianIds = [...new Set(d.students.flatMap((x) => (x.guardians || []).map((g) => g.id)))];
  return (
    <Screen onRefresh={reload}>
      {head}
      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <GradeBadge g={c.grade} size={56} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontFamily: F.displayBold, fontSize: 21, letterSpacing: -0.5 }}>{c.name}</Text>
            <T muted style={{ fontSize: 13 }}>{f.grade(c.grade)} · {c.teacher_name || "No teacher"}</T>
          </View>
        </View>
        <Chips>
          {!!c.subject && <Chip label={c.subject} />}
          {!!c.room && <Chip label={`Room ${c.room}`} icon="map" />}
          {!!c.schedule && <Chip label={c.schedule} icon="clock" />}
        </Chips>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Btn small icon="chat" label="Message all families" onPress={() => (guardianIds.length ? compose({ to: guardianIds, subject: `${c.name} · ` }) : toast("No families are linked to this class yet.", true))} />
          <Btn small variant="ghost" icon="megaphone" label="Post" onPress={() => newPost({ class_id: id, onDone: reload })} />
        </View>
      </Card>
      <Pills items={[["roster", "Roster", d.students.length], ["gradebook", "Gradebook", d.assignments.length], ["attendance", "Attendance"], ["posts", "Posts & events", d.posts.length + d.events.length]]} value={tab} onChange={setTab} />
      {tab === "roster" ? <Roster d={d} /> : tab === "gradebook" ? <Gradebook d={d} reload={reload} /> : tab === "attendance" ? <Attendance d={d} reload={reload} /> : <ClassPosts d={d} reload={reload} />}
    </Screen>
  );
}

function Roster({ d }: { d: Detail }) {
  const { role } = useMe();
  const compose = useCompose();
  if (!d.students.length) return <Card><Empty icon="users" title="No students enrolled" text={role === "admin" ? "Edit the class to enroll students." : ""} /></Card>;
  return (
    <Card pad={0} style={{ paddingHorizontal: 14 }}>
      {d.students.map((st, i) => (
        <View key={st.id}>
          {i > 0 && <Divider />}
          <Pressable onPress={() => router.push(`/student/${st.id}`)} style={({ pressed }) => ({ paddingVertical: 12, gap: 8, opacity: pressed ? 0.7 : 1 })}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Avatar name={st.name} role="student" />
              <View style={{ flex: 1 }}>
                <T style={{ fontFamily: F.semibold }}>{st.name}</T>
                <T dim style={{ fontSize: 12 }}>{st.student_no || f.grade(st.grade)}</T>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={{ color: scoreColor(st.average), fontFamily: F.displayBold, fontSize: 17 }}>{f.pct(st.average)}</Text>
                <T dim style={{ fontSize: 11 }}>att. {f.pct(st.attendance_rate)}</T>
              </View>
            </View>
            <Chips>
              {(st.guardians || []).map((g) => <Chip key={g.id} label={g.name + (g.last_login ? "" : " · not signed in")} tone={g.last_login ? "plain" : "amber"} />)}
              {!(st.guardians || []).length && <Chip label="No family linked" />}
              {st.account ? (st.account.active ? (st.account.last_login ? <Chip label={`Student login · ${f.ago(st.account.last_login)}`} tone="lime" /> : <Chip label="Student not signed in yet" tone="amber" />) : <Chip label="Student login off" tone="rose" />)
                : <Chip label={st.grade >= STUDENT_MIN_GRADE ? "No student login" : "Family only (K–5)"} />}
            </Chips>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {st.account && !!st.account.active && <Btn small variant="ghost" icon="chat" label="Student" onPress={() => compose({ to: [st.account!.id], student_id: st.id, subject: `${d.class.name} · ` })} />}
              {!!(st.guardians || []).length && <Btn small variant="soft" icon="chat" label="Family" onPress={() => compose({ to: st.guardians!.map((g) => g.id), student_id: st.id, subject: `${st.first_name} · ${d.class.name}` })} />}
            </View>
          </Pressable>
        </View>
      ))}
    </Card>
  );
}

function Gradebook({ d, reload }: { d: Detail; reload: () => any }) {
  const { open } = useSheet();
  const g: Record<string, Grade> = {};
  d.grades.forEach((x) => (g[x.assignment_id + ":" + x.student_id] = x));
  return (
    <>
      <T muted style={{ fontSize: 13 }}>Tap an assignment to enter scores and comments. Families see them right away.</T>
      <Btn icon="plus" label="New assignment" full onPress={() => open(<AssignmentForm classId={d.class.id} onDone={reload} />)} />
      {d.assignments.length && d.students.length ? (
        <>
          {d.assignments.map((a) => {
            const scores = d.students.map((st) => g[a.id + ":" + st.id]).filter((x) => x && x.score != null);
            const avg = scores.length ? scores.reduce((t, x) => t + (100 * x.score!) / a.max_points, 0) / scores.length : null;
            return (
              <Pressable key={a.id} onPress={() => { haptic.tap(); open(<GradeSheet a={a} students={d.students} g={g} onDone={reload} />); }} style={({ pressed }) => [s.card, { padding: 14, flexDirection: "row", alignItems: "center", gap: 12, opacity: pressed ? 0.8 : 1 }]}>
                <View style={{ flex: 1, gap: 3 }}>
                  <T style={{ fontFamily: F.semibold }}>{a.title}</T>
                  <T dim style={{ fontSize: 12 }}>{a.category} · /{+a.max_points}{a.due_date ? " · due " + f.day(a.due_date) : ""}</T>
                  <T muted style={{ fontSize: 12 }}>{scores.length}/{d.students.length} graded</T>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ color: scoreColor(avg), fontFamily: F.displayBold, fontSize: 18 }}>{f.pct(avg)}</Text>
                  <T dim style={{ fontSize: 10.5 }}>class avg</T>
                </View>
                <Icon name="chevron" size={18} color={C.text3} />
              </Pressable>
            );
          })}
          <Card>
            <CardHead title="Student averages" icon="chart" />
            {d.students.map((st, i) => (
              <View key={st.id}>{i > 0 && <Divider />}
                <Row onPress={() => router.push(`/student/${st.id}`)} left={<Avatar name={st.name} role="student" size={30} />} title={st.name} right={<Text style={{ color: scoreColor(st.average), fontFamily: F.displayBold, fontSize: 16 }}>{f.pct(st.average)}</Text>} />
              </View>
            ))}
          </Card>
        </>
      ) : <Card><Empty icon="chart" title={d.assignments.length ? "No students enrolled yet" : "No assignments yet"} text="Create an assignment to start the gradebook." /></Card>}
    </>
  );
}

function AssignmentForm({ classId, onDone }: { classId: number; onDone: () => any }) {
  const { close } = useSheet();
  const toast = useToast();
  const [v, setV] = useState({ title: "", category: "Homework", due: null as Date | null, max: "100", description: "" });
  return (
    <SheetFrame title="New assignment" sub="It appears in each family's view of their child's progress." actions={[{ label: "Create", variant: "aurora", onPress: async () => {
      if (!v.title.trim()) throw new Error("Add a title.");
      await api(`/api/classes/${classId}/assignments`, { method: "POST", body: { title: v.title, category: v.category, due_date: v.due ? f.localDayKey(v.due) : "", max_points: +v.max || 100, description: v.description } });
      close(); toast("Assignment created"); onDone();
    } }]}>
      <Field label="Title"><Input value={v.title} onChangeText={(t) => setV({ ...v, title: t })} maxLength={140} placeholder="e.g. Chapter 4 review" /></Field>
      <Field label="Type"><Select value={v.category} onChange={(x) => setV({ ...v, category: x })} options={["Homework", "Classwork", "Quiz", "Test", "Project", "Lab", "Essay", "Participation"].map((x) => ({ value: x, label: x }))} /></Field>
      <View style={{ flexDirection: "row", gap: 16, alignItems: "flex-start" }}>
        <Field label="Due date">
          {v.due ? <DateField mode="date" value={v.due} onChange={(d) => setV({ ...v, due: d })} /> : <Btn small variant="ghost" icon="calendar" label="Set due date" onPress={() => setV({ ...v, due: new Date(Date.now() + 7 * 86400000) })} />}
        </Field>
        <View style={{ flex: 1 }}><Field label="Out of"><Input value={v.max} onChangeText={(t) => setV({ ...v, max: t.replace(/[^0-9.]/g, "") })} keyboardType="decimal-pad" /></Field></View>
      </View>
      <Field label="Description (optional)"><Input value={v.description} onChangeText={(t) => setV({ ...v, description: t })} multiline maxLength={4000} /></Field>
    </SheetFrame>
  );
}

function GradeSheet({ a, students, g, onDone }: { a: Assignment; students: Stu[]; g: Record<string, Grade>; onDone: () => any }) {
  const { close } = useSheet();
  const toast = useToast();
  const [rows, setRows] = useState(() => students.map((st) => {
    const x = g[a.id + ":" + st.id];
    return { id: st.id, name: st.name, score: x && x.score != null ? String(+x.score) : "", comment: x ? x.comment || "" : "" };
  }));
  const [notifyLow, setNotifyLow] = useState(false);
  const upd = (i: number, k: "score" | "comment", v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <SheetFrame
      title={a.title}
      sub={`${a.category} · out of ${+a.max_points}${a.due_date ? " · due " + f.day(a.due_date) : ""}`}
      actions={[
        { label: "Delete", variant: "danger", icon: "trash", onPress: async () => {
          if (!(await confirm("Delete this assignment?", "Its scores and comments are removed for every student.", "Delete", true))) return;
          await api(`/api/assignments/${a.id}`, { method: "DELETE" }); close(); toast("Assignment deleted"); onDone();
        } },
        { label: "Save grades", variant: "aurora", onPress: async () => {
          const grades = rows.map((r) => ({ student_id: r.id, score: r.score === "" ? null : +r.score, comment: r.comment }));
          if (grades.some((x) => x.score != null && isNaN(x.score))) throw new Error("Scores must be numbers.");
          const r = await api<{ notified: number }>(`/api/assignments/${a.id}/grades`, { method: "PUT", body: { grades, notify_low: notifyLow } });
          close();
          toast("Grades saved" + (r.notified ? ` · ${r.notified} famil${r.notified === 1 ? "y" : "ies"} checked in with` : ""));
          onDone();
        } },
      ]}
    >
      {rows.map((r, i) => {
        const p = r.score === "" ? null : f.pctOf(+r.score, a.max_points);
        return (
          <View key={r.id} style={[s.card, { padding: 12, gap: 10 }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Avatar name={r.name} role="student" size={30} />
              <T style={{ flex: 1, fontFamily: F.semibold }} numberOfLines={1}>{r.name}</T>
              <TextInput value={r.score} onChangeText={(v) => upd(i, "score", v.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" placeholder="—" placeholderTextColor={C.text3} keyboardAppearance="dark"
                style={{ width: 70, height: 42, borderRadius: 12, borderWidth: 1, borderColor: p != null && p < 70 ? C.rose : C.line2, backgroundColor: "rgba(255,255,255,0.05)", color: C.text, fontFamily: F.semibold, fontSize: 17, textAlign: "center" }} />
              <T dim mono style={{ fontSize: 12, width: 44 }}>/ {+a.max_points}</T>
            </View>
            <Input value={r.comment} onChangeText={(v) => upd(i, "comment", v)} maxLength={2000} placeholder="Comment for the family (optional)" style={{ minHeight: 40, fontSize: 14 }} />
          </View>
        );
      })}
      <Toggle label="Check in with the family below 70%" sub="Starts a conversation with the family when a score is below 70%" value={notifyLow} onChange={setNotifyLow} />
    </SheetFrame>
  );
}

const STATUSES: [string, string, string][] = [["present", "P", C.green], ["absent", "A", C.rose], ["tardy", "L", C.amber], ["excused", "E", C.violet]];

function Attendance({ d, reload }: { d: Detail; reload: () => any }) {
  const toast = useToast();
  const [day, setDay] = useState(new Date());
  const [recs, setRecs] = useState<Record<number, { status: string; note: string }> | null>(null);
  const [taken, setTaken] = useState(false);
  const [notify, setNotify] = useState(true);
  const [noteOpen, setNoteOpen] = useState<number | null>(null);
  const key = f.localDayKey(day);
  const load = useCallback(async () => {
    setRecs(null);
    try {
      const r = await api<{ student_id: number; status: string; note: string }[]>(`/api/classes/${d.class.id}/attendance?day=${key}`);
      const map: Record<number, { status: string; note: string }> = {};
      d.students.forEach((st) => (map[st.id] = { status: "present", note: "" }));
      r.forEach((x) => (map[x.student_id] = { status: x.status, note: x.note || "" }));
      setRecs(map);
      setTaken(r.length > 0);
    } catch (e: any) {
      toast(e.message, true);
    }
  }, [d, key, toast]);
  useEffect(() => { load(); }, [load]);
  const set = (id: number, k: "status" | "note", v: string) => setRecs((m) => ({ ...m!, [id]: { ...m![id], [k]: v } }));
  const save = async () => {
    try {
      const records = d.students.map((st) => ({ student_id: st.id, status: recs![st.id].status, note: recs![st.id].note }));
      const r = await api<{ notified: number }>(`/api/classes/${d.class.id}/attendance`, { method: "PUT", body: { day: key, records, notify } });
      toast(`Attendance saved${r.notified ? ` · ${r.notified} famil${r.notified === 1 ? "y" : "ies"} notified` : ""}`);
      await load();
      reload();
    } catch (e: any) {
      toast(e.message, true);
    }
  };
  return (
    <>
      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <DateField mode="date" value={day} onChange={setDay} />
          {taken ? <Chip label="Taken" tone="lime" icon="check" /> : <Chip label="Not taken yet" tone="amber" />}
        </View>
        <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap" }}>
          {STATUSES.map(([k, l, c]) => <T key={k} muted style={{ fontSize: 12 }}><Text style={{ color: c, fontFamily: F.mono }}>{l}</Text> {k === "tardy" ? "Late" : k[0].toUpperCase() + k.slice(1)}</T>)}
        </View>
        <Btn small variant="ghost" icon="check" label="Mark all present" onPress={() => { haptic.light(); setRecs((m) => Object.fromEntries(Object.entries(m!).map(([k, v]) => [k, { ...v, status: "present" }]))); }} />
      </Card>
      {!recs ? <Loading /> : d.students.length ? (
        <Card pad={0} style={{ paddingHorizontal: 14 }}>
          {d.students.map((st, i) => {
            const r = recs[st.id];
            return (
              <View key={st.id} style={{ paddingVertical: 12, gap: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Avatar name={st.name} role="student" size={32} />
                  <View style={{ flex: 1 }}>
                    <T style={{ fontFamily: F.semibold }} numberOfLines={1}>{st.name}</T>
                    <T dim style={{ fontSize: 11.5 }} numberOfLines={1}>{(st.guardians || []).length ? st.guardians!.map((g) => g.name).join(", ") : "No family linked"}</T>
                  </View>
                  <Pressable hitSlop={8} onPress={() => setNoteOpen(noteOpen === st.id ? null : st.id)}><Icon name="edit" size={17} color={r.note ? C.violet : C.text3} /></Pressable>
                </View>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {STATUSES.map(([k, l, c]) => {
                    const on = r.status === k;
                    return (
                      <Pressable key={k} accessibilityLabel={`${st.name}: ${k}`} onPress={() => { haptic.tap(); set(st.id, "status", k); }}
                        style={({ pressed }) => ({ flex: 1, height: 50, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: on ? c : pressed ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.04)", borderWidth: 1, borderColor: on ? c : C.line2 })}>
                        <Text style={{ color: on ? C.bg : C.text2, fontFamily: F.displayBold, fontSize: 19 }}>{l}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                {(noteOpen === st.id || !!r.note) && <Input value={r.note} onChangeText={(v) => set(st.id, "note", v)} maxLength={400} placeholder="Note (optional)" style={{ minHeight: 40, fontSize: 14 }} />}
              </View>
            );
          })}
        </Card>
      ) : <Card><Empty icon="users" title="No students enrolled" /></Card>}
      <Card style={{ gap: 12 }}>
        <Toggle label="Message families right away" sub="When a child is marked absent or late" value={notify} onChange={setNotify} />
        <Btn icon="check" label="Save attendance" full onPress={save} disabled={!recs || !d.students.length} />
      </Card>
    </>
  );
}

function ClassPosts({ d, reload }: { d: Detail; reload: () => any }) {
  const { role, school } = useMe();
  const newPost = useNewPost();
  const addEvent = useEventForm();
  const toast = useToast();
  const run = useRun();
  return (
    <>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Btn small icon="plus" label="Post to class" onPress={() => newPost({ class_id: d.class.id, onDone: reload })} />
        <Btn small variant="soft" icon="calendar" label="Add event" onPress={() => addEvent({ class_id: d.class.id, onDone: reload })} />
      </View>
      <Label>Class posts</Label>
      {d.posts.length ? d.posts.map((p) => (
        <PostCard key={p.id} p={p} role={role} onDelete={run(async () => {
          if (!(await confirm("Delete this announcement?", "It disappears for everyone who could see it.", "Delete", true))) return;
          await api(`/api/posts/${p.id}`, { method: "DELETE" }); toast("Deleted"); await reload();
        })} />
      )) : <Card><Empty icon="megaphone" title="Nothing here yet" /></Card>}
      <Card>
        <CardHead title="Class events" icon="calendar" />
        {d.events.length ? d.events.slice(0, 20).map((e, i) => <View key={e.id}>{i > 0 && <Divider />}<EventRow e={e} school={school} /></View>)
          : <Empty icon="calendar" title="Nothing scheduled" text="Upcoming events will appear here." />}
      </Card>
    </>
  );
}
