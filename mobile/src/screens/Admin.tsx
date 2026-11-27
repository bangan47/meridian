import React, { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, Share, Text, View } from "react-native";
import { router } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { api, session } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { useApi } from "@/lib/hooks";
import * as f from "@/lib/format";
import { STUDENT_MIN_GRADE } from "@/lib/nav";
import { Avatar, Btn, Card, CardHead, CheckRow, Chip, Chips, Divider, Empty, ErrorView, Field, IconBtn, Input, Label, Loading, Note, Pills, PlusBtn, Screen, SearchBox, T, Toggle, s } from "@/components/ui";
import { confirm, SheetFrame, Select, useRun, useSheet, useToast } from "@/components/sheet";
import { Logo, Icon } from "@/components/icons";
import { useCompose } from "./Messages";
import { langOptions } from "./Account";
import { C, F } from "@/theme";

type URole = "teacher" | "parent" | "student" | "admin";
type User = {
  id: number; role: URole; username: string; display_name: string; title: string; email: string; phone: string; language: string; active: number;
  last_login: string | null; must_change_pw: number; children?: { id: number; first_name: string; last_name: string; grade: number }[];
  classes?: { id: number; name: string }[]; student?: { id: number; grade: number } | null;
};
type AStudent = { id: number; first_name: string; last_name: string; grade: number; student_no: string; dob: string; notes: string;
  guardians: { id: number; name: string; relation: string; last_login: string | null }[]; class_ids: number[]; account: { id: number; username: string; active: number; last_login: string | null } | null };

/** The admin create/edit forms, opened as sheets from anywhere. */
export function useAdminForms(onDone?: () => any) {
  const { open } = useSheet();
  const done = useCallback(() => { onDone && onDone(); }, [onDone]);
  return {
    user: (r: URole, u: User | null = null, pre: number[] = []) => open(<UserForm r={r} u={u} pre={pre} onDone={done} />),
    student: (st: AStudent | null = null) => open(<StudentForm st={st} onDone={done} />),
    klass: (c: any = null) => open(<ClassForm c={c} onDone={done} />),
  };
}

/* ───────── People ───────── */
const LABEL: Record<URole, string> = { teacher: "Teachers", parent: "Families", student: "Students 6–12", admin: "Admins" };
const ONE: Record<URole, string> = { teacher: "teacher", parent: "family", student: "student login", admin: "administrator" };

export function PeopleScreen() {
  const { me } = useMe();
  const { data, error, reload } = useApi<User[]>("/api/admin/users");
  const [tab, setTab] = useState<URole>("teacher");
  const [q, setQ] = useState("");
  const forms = useAdminForms(reload);
  const compose = useCompose();
  const { open } = useSheet();
  const run = useRun();
  const all = data || [];
  const list = all.filter((u) => u.role === tab).filter((u) => (u.display_name + u.username + u.email + JSON.stringify(u.children || u.classes || u.student || "")).toLowerCase().includes(q.toLowerCase()));
  return (
    <Screen largeHeader title="People" sub="Logins for everyone in your school" right={<PlusBtn label={`Add ${ONE[tab]}`} onPress={() => forms.user(tab)} />} onRefresh={reload}>
      <Pills items={(["teacher", "parent", "student", "admin"] as URole[]).map((r) => [r, LABEL[r], all.filter((u) => u.role === r).length])} value={tab} onChange={setTab} />
      <SearchBox value={q} onChange={setQ} placeholder={`Search ${LABEL[tab].toLowerCase()}`} />
      {error ? <ErrorView error={error} onRetry={reload} /> : !data ? <Loading /> : list.length ? (
        <Card pad={0} style={{ paddingHorizontal: 14 }}>
          {list.map((u, i) => (
            <View key={u.id} style={{ paddingVertical: 12, gap: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, opacity: u.active ? 1 : 0.5 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Avatar name={u.display_name} role={u.role} />
                <View style={{ flex: 1 }}>
                  <T style={{ fontFamily: F.semibold }} numberOfLines={1}>{u.display_name}</T>
                  <T dim mono style={{ fontSize: 11.5 }} numberOfLines={1}>@{u.username}{u.must_change_pw ? "  · temporary password" : ""}</T>
                </View>
                <T dim style={{ fontSize: 11.5 }}>{u.active ? (u.last_login ? f.ago(u.last_login) : "never") : "off"}</T>
              </View>
              <Chips>
                {tab === "parent" ? ((u.children || []).length ? u.children!.map((c) => <Chip key={c.id} label={`${c.first_name} · ${f.gradeShort(c.grade)}`} />) : <Chip label="None linked" />)
                  : tab === "teacher" ? ((u.classes || []).length ? u.classes!.map((c) => <Chip key={c.id} label={c.name} />) : <Chip label="No classes" />)
                    : tab === "student" ? (u.student ? <Chip label={f.grade(u.student.grade)} tone="violet" /> : <Chip label="Not linked" />) : <Chip label={u.title || "Administrator"} />}
                {!!u.language && <Chip label={u.language} icon="lang" />}
                {!u.active ? <Chip label="Deactivated" tone="rose" /> : !u.last_login ? <Chip label="Never signed in" tone="amber" /> : null}
              </Chips>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {u.id !== me.id && <IconBtn icon="chat" label="Message" onPress={() => compose({ to: [u.id] })} />}
                {u.id !== me.id && <IconBtn icon="key" label="Reset password" onPress={run(async () => {
                  if (!(await confirm(`Reset ${u.display_name}'s password?`, "They'll be signed out everywhere and get a new temporary password.", "Reset password"))) return;
                  const r = await api<{ username: string; password: string }>(`/api/admin/users/${u.id}/reset-password`, { method: "POST" });
                  open(<Credentials name={u.display_name} username={r.username} password={r.password} />);
                  reload();
                })} />}
                <IconBtn icon="edit" label="Edit" onPress={() => forms.user(tab, u)} />
              </View>
            </View>
          ))}
        </Card>
      ) : <Card><Empty icon="users" title={q ? "No matches" : `No ${LABEL[tab].toLowerCase()} yet`}>{!q && <Btn small icon="plus" label={`Add ${ONE[tab]}`} onPress={() => forms.user(tab)} style={{ marginTop: 8 }} />}</Empty></Card>}
    </Screen>
  );
}

function UserForm({ r, u, pre, onDone }: { r: URole; u: User | null; pre: number[]; onDone: () => void }) {
  const { me, school } = useMe();
  const { open, close } = useSheet();
  const toast = useToast();
  const [studs, setStuds] = useState<AStudent[] | null>(r === "parent" || r === "student" ? null : []);
  const [v, setV] = useState({ display_name: u ? u.display_name : "", title: u ? u.title : "", relation: "", email: u ? u.email : "", phone: u ? u.phone : "", language: u ? u.language : school.language, active: u ? !!u.active : true });
  const [kids, setKids] = useState<Set<number>>(new Set(u ? (u.children || []).map((c) => c.id) : pre));
  const [stuPick, setStuPick] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const word = { teacher: "teacher", parent: "family", admin: "administrator", student: "student" }[r];
  useEffect(() => {
    if (r !== "parent" && r !== "student") return;
    api<AStudent[]>("/api/admin/students").then((all) => {
      setStuds(all);
      if (r === "student" && !u) {
        const el = all.filter((st) => st.grade >= STUDENT_MIN_GRADE && (!st.account || pre.includes(st.id)));
        const first = el.find((st) => pre.includes(st.id)) || el[0];
        if (first) { setStuPick(first.id); setV((x) => ({ ...x, display_name: first.first_name + " " + first.last_name })); }
      }
    }).catch((e) => toast(e.message, true));
  }, [r, u, pre, toast]);
  const eligible = (studs || []).filter((st) => st.grade >= STUDENT_MIN_GRADE && (!st.account || pre.includes(st.id)));
  const save = async () => {
    if (!v.display_name.trim()) throw new Error("Add a name.");
    if (u) {
      await api(`/api/admin/users/${u.id}`, { method: "PATCH", body: { display_name: v.display_name, title: v.title || u.title || "", email: v.email, phone: v.phone, language: v.language, active: u.id === me.id ? true : v.active, student_ids: r === "parent" ? [...kids] : null } });
      close(); toast("Saved"); onDone();
      return;
    }
    if (r === "student" && !stuPick) throw new Error("There's no student in grades 6–12 without a login.");
    const res = await api<{ username: string; password: string }>("/api/admin/users", { method: "POST", body: {
      role: r, display_name: v.display_name, title: r === "student" ? "Student" : v.title || "", email: v.email, phone: v.phone, language: v.language,
      student_ids: [...kids], relation: v.relation || "Parent", student_id: stuPick,
    } });
    onDone();
    open(<Credentials name={v.display_name} username={res.username} password={res.password} />); // swaps this sheet for the login card
  };
  return (
    <SheetFrame
      title={u ? `Edit ${u.display_name}` : r === "student" ? "Add a student login" : `Add a ${word}`}
      sub={u ? `@${u.username}` : r === "student" ? "Students in grades 6–12 can have their own login for assignments, grades and messages with their teachers. They choose their own password the first time they sign in." : "Meridian creates a username and a temporary password. They choose their own password the first time they sign in."}
      actions={[{ label: u ? "Save" : `Create ${word} login`, variant: "aurora", onPress: save }]}
    >
      {r === "student" && !u && (studs == null ? <Loading /> : eligible.length ? (
        <Field label="Student" hint="Only students in grades 6–12 without a login are listed.">
          <Select value={stuPick} searchable onChange={(id) => { setStuPick(id); const st = eligible.find((x) => x.id === id); if (st) setV({ ...v, display_name: st.first_name + " " + st.last_name }); }}
            options={eligible.map((st) => ({ value: st.id as number | null, label: `${st.first_name} ${st.last_name}`, sub: f.grade(st.grade) }))} />
        </Field>
      ) : <Note>Every student in grades 6–12 already has a login. Enroll a student in grade 6 or above first.</Note>)}
      <Field label={r === "parent" ? "Parent / guardian name" : "Full name"}><Input value={v.display_name} onChangeText={(x) => setV({ ...v, display_name: x })} maxLength={80} autoCorrect={false} autoCapitalize="words" textContentType="name" /></Field>
      {r !== "student" && (
        <Field label={`${r === "parent" ? "Relationship" : "Title"} (optional)`}>
          <Input value={r === "parent" ? v.relation : v.title} onChangeText={(x) => setV(r === "parent" ? { ...v, relation: x } : { ...v, title: x })} maxLength={80} placeholder={r === "parent" ? "Mother, Father, Guardian…" : r === "teacher" ? "e.g. Grade 4 Homeroom" : "e.g. Deputy Head"} />
        </Field>
      )}
      <Field label="Email"><Input value={v.email} onChangeText={(x) => setV({ ...v, email: x })} keyboardType="email-address" autoCapitalize="none" maxLength={120} /></Field>
      <Field label="Phone"><Input value={v.phone} onChangeText={(x) => setV({ ...v, phone: x })} keyboardType="phone-pad" maxLength={40} /></Field>
      <Field label="Preferred language"><Select value={v.language} onChange={(x) => setV({ ...v, language: x })} options={langOptions} searchable /></Field>
      {r === "parent" && (
        <Field label={`Children${kids.size ? ` · ${kids.size} linked` : ""}`}>
          {studs == null ? <Loading /> : studs.length ? (
            <>
              <SearchBox value={q} onChange={setQ} placeholder="Search students" />
              <View style={{ maxHeight: 280, borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 10 }}>
                <ScrollArea>
                  {studs.filter((st) => (st.first_name + " " + st.last_name).toLowerCase().includes(q.toLowerCase())).map((st) => (
                    <CheckRow key={st.id} checked={kids.has(st.id)} onPress={() => { const n = new Set(kids); n.has(st.id) ? n.delete(st.id) : n.add(st.id); setKids(n); }}>
                      <Avatar name={st.first_name + " " + st.last_name} role="student" size={30} />
                      <View style={{ flex: 1 }}>
                        <T style={{ fontFamily: F.semibold, fontSize: 14.5 }}>{st.first_name} {st.last_name}</T>
                        <T dim style={{ fontSize: 12 }} numberOfLines={1}>{f.grade(st.grade)}{st.guardians.length ? " · " + st.guardians.map((g) => g.name).join(", ") : ""}</T>
                      </View>
                    </CheckRow>
                  ))}
                </ScrollArea>
              </View>
            </>
          ) : <Note>Enroll students first, then link them to this family.</Note>}
        </Field>
      )}
      {u && u.id !== me.id && <Toggle label="Account active" sub="Switching it off signs them out and blocks sign-in" value={v.active} onChange={(x) => setV({ ...v, active: x })} />}
    </SheetFrame>
  );
}

const ScrollArea = ({ children }: { children: React.ReactNode }) => <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">{children}</ScrollView>;

/** The one-time login card shown after creating a login or resetting a password. */
export function Credentials({ name, username, password }: { name: string; username: string; password: string }) {
  const { school } = useMe();
  const { close } = useSheet();
  const toast = useToast();
  const url = session.server + "/login";
  const text = `${school.name} on Meridian\nSign in: ${url}\nUsername: ${username}\nTemporary password: ${password}\nYou'll choose your own password after signing in.`;
  return (
    <SheetFrame
      title={`${name}'s login is ready`}
      sub="Share these details privately. This temporary password is shown only once."
      actions={[
        { label: "Copy", icon: "copy", onPress: async () => { await Clipboard.setStringAsync(text); toast("Copied to clipboard"); } },
        { label: "Share", icon: "share", variant: "soft", onPress: async () => { await Share.share({ message: text }); } },
        { label: "Done", variant: "aurora", onPress: close },
      ]}
    >
      <View style={[s.card, { padding: 18, gap: 14, borderColor: "rgba(155,140,255,0.4)" }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Logo size={26} />
          <T style={{ fontFamily: F.semibold }}>{school.name}</T>
        </View>
        {[["Sign in at", url], ["Username", username], ["Password", password]].map(([k, v]) => (
          <View key={k} style={{ gap: 3 }}>
            <Label>{k}</Label>
            <Text selectable style={{ color: k === "Password" ? C.lime : C.text, fontFamily: F.mono, fontSize: k === "Sign in at" ? 13 : 18 }}>{v}</Text>
          </View>
        ))}
        <T dim style={{ fontSize: 12.5 }}>They'll be asked to choose their own password the first time they sign in.</T>
      </View>
      <Note icon="shield">Send these through a channel only this person can see, or show them this card in person.</Note>
    </SheetFrame>
  );
}

/* ───────── Students (admin) ───────── */
export function StudentsScreen() {
  const { data, error, reload } = useApi<AStudent[]>("/api/admin/students");
  const forms = useAdminForms(reload);
  const toast = useToast();
  const run = useRun();
  const [q, setQ] = useState("");
  const [grade, setGrade] = useState<string>("all");
  const list = (data || []).filter((st) => (grade === "all" || st.grade === +grade) && (st.first_name + " " + st.last_name + " " + st.student_no + " " + st.guardians.map((g) => g.name).join(" ")).toLowerCase().includes(q.toLowerCase()));
  const grades = [...new Set((data || []).map((st) => st.grade))].sort((a, b) => a - b);
  return (
    <Screen largeHeader title="Students" sub={data ? `${data.length} enrolled · K–12` : ""} right={<PlusBtn label="Enroll student" onPress={() => forms.student()} />} onRefresh={reload}>
      <SearchBox value={q} onChange={setQ} placeholder="Search students or families" />
      <Pills items={[["all", "All grades"], ...grades.map((g) => [String(g), f.grade(g)] as [string, string])]} value={grade} onChange={setGrade} />
      {error ? <ErrorView error={error} onRetry={reload} /> : !data ? <Loading /> : list.length ? (
        <Card pad={0} style={{ paddingHorizontal: 14 }}>
          {list.map((st, i) => (
            <Pressable key={st.id} onPress={() => router.push(`/student/${st.id}`)} style={({ pressed }) => ({ paddingVertical: 12, gap: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, opacity: pressed ? 0.7 : 1 })}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Avatar name={st.first_name + " " + st.last_name} role="student" />
                <View style={{ flex: 1 }}>
                  <T style={{ fontFamily: F.semibold }}>{st.first_name} {st.last_name}</T>
                  <T dim mono style={{ fontSize: 11.5 }}>{st.student_no} · {f.plural(st.class_ids.length, "class", "classes")}</T>
                </View>
                <Chip label={f.grade(st.grade)} tone="violet" />
              </View>
              <Chips>
                {st.guardians.map((g) => <Chip key={g.id} label={g.name + (g.last_login ? "" : " · not signed in")} tone={g.last_login ? "plain" : "amber"} />)}
                {st.grade < STUDENT_MIN_GRADE ? <Chip label="Family only (K–5)" /> : st.account ? <Chip label={`@${st.account.username}${st.account.active ? (st.account.last_login ? "" : " · not signed in") : " · off"}`} tone={st.account.active ? (st.account.last_login ? "plain" : "amber") : "rose"} /> : null}
              </Chips>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {!st.guardians.length && <Btn small variant="soft" icon="plus" label="Add family login" onPress={() => forms.user("parent", null, [st.id])} />}
                {st.grade >= STUDENT_MIN_GRADE && !st.account && <Btn small variant="soft" icon="key" label="Create login" onPress={() => forms.user("student", null, [st.id])} />}
                <IconBtn icon="edit" label="Edit" onPress={() => forms.student(st)} />
                <IconBtn icon="trash" label="Remove" onPress={run(async () => {
                  if (!(await confirm(`Remove ${st.first_name} ${st.last_name}?`, "This permanently deletes their grades and attendance. Family logins are kept.", "Remove student", true))) return;
                  await api(`/api/admin/students/${st.id}`, { method: "DELETE" }); toast("Student removed"); await reload();
                })} />
              </View>
            </Pressable>
          ))}
        </Card>
      ) : <Card><Empty icon="child" title={data.length ? "No matches" : "No students yet"} text={data.length ? "" : "Enroll your first student. Any grade from K to 12."} /></Card>}
    </Screen>
  );
}

function StudentForm({ st, onDone }: { st: AStudent | null; onDone: () => void }) {
  const { open, close } = useSheet();
  const toast = useToast();
  const [cls, setCls] = useState<{ id: number; name: string; grade: number; teacher_name: string | null }[] | null>(null);
  const [parents, setParents] = useState<User[] | null>(null);
  const [v, setV] = useState({ first_name: st ? st.first_name : "", last_name: st ? st.last_name : "", grade: st ? st.grade : 0, student_no: st ? st.student_no : "", dob: st ? st.dob : "", notes: st ? st.notes : "" });
  const [inClass, setInClass] = useState<Set<number>>(new Set(st ? st.class_ids : []));
  const [fams, setFams] = useState<Set<number>>(new Set(st ? st.guardians.map((g) => g.id) : []));
  const [allGrades, setAllGrades] = useState(false);
  useEffect(() => {
    Promise.all([api("/api/classes"), api("/api/admin/users?role=parent")]).then(([c, p]) => { setCls(c); setParents(p); }).catch((e) => toast(e.message, true));
  }, [toast]);
  const toggle = (set: Set<number>, fn: (s: Set<number>) => void, id: number) => { const n = new Set(set); n.has(id) ? n.delete(id) : n.add(id); fn(n); };
  const save = async () => {
    if (!v.first_name.trim()) throw new Error("Add a first name.");
    const body = { ...v, class_ids: [...inClass], guardian_ids: [...fams] };
    if (st) {
      await api(`/api/admin/students/${st.id}`, { method: "PATCH", body });
      close(); toast("Saved"); onDone();
      return;
    }
    const r = await api<{ id: number }>("/api/admin/students", { method: "POST", body });
    onDone();
    if (!body.guardian_ids.length) {
      close();
      setTimeout(async () => {
        if (await confirm(`${v.first_name} is enrolled`, "Would you like to create a family login for them now?", "Add family login")) open(<UserForm r="parent" u={null} pre={[r.id]} onDone={onDone} />);
      }, 450);
      return;
    }
    close(); toast("Student enrolled");
  };
  const shownCls = (cls || []).filter((c) => allGrades || c.grade === v.grade || inClass.has(c.id));
  return (
    <SheetFrame title={st ? `Edit ${st.first_name} ${st.last_name}` : "Enroll a student"} actions={[{ label: st ? "Save" : "Enroll student", variant: "aurora", onPress: save }]}>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="First name"><Input value={v.first_name} onChangeText={(x) => setV({ ...v, first_name: x })} maxLength={60} autoCorrect={false} autoCapitalize="words" textContentType="givenName" /></Field></View>
        <View style={{ flex: 1 }}><Field label="Last name"><Input value={v.last_name} onChangeText={(x) => setV({ ...v, last_name: x })} maxLength={60} autoCorrect={false} autoCapitalize="words" textContentType="familyName" /></Field></View>
      </View>
      <Field label="Grade"><Select value={v.grade} onChange={(g) => setV({ ...v, grade: g })} options={Array.from({ length: 13 }, (_, g) => ({ value: g, label: f.grade(g) }))} /></Field>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Student number (optional)"><Input value={v.student_no} onChangeText={(x) => setV({ ...v, student_no: x })} maxLength={40} /></Field></View>
        <View style={{ flex: 1 }}><Field label="Date of birth (optional)"><Input value={v.dob} onChangeText={(x) => setV({ ...v, dob: x })} maxLength={10} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" /></Field></View>
      </View>
      <Field label={`Classes${inClass.size ? ` · ${inClass.size}` : ""}`}>
        <Toggle label="Show all grades" value={allGrades} onChange={setAllGrades} />
        {cls == null ? <Loading /> : shownCls.length ? shownCls.map((c) => (
          <CheckRow key={c.id} checked={inClass.has(c.id)} onPress={() => toggle(inClass, setInClass, c.id)}>
            <View style={{ flex: 1 }}><T style={{ fontSize: 14.5, fontFamily: F.semibold }}>{c.name}</T><T dim style={{ fontSize: 12 }}>{f.grade(c.grade)} · {c.teacher_name || "No teacher"}</T></View>
          </CheckRow>
        )) : <T muted style={{ fontSize: 13 }}>No classes for this grade yet.</T>}
      </Field>
      <Field label={`Family logins${fams.size ? ` · ${fams.size}` : ""}`}>
        {parents == null ? <Loading /> : parents.length ? (
          <View style={{ maxHeight: 260, borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 10 }}>
            <ScrollArea>
              {parents.map((p) => (
                <CheckRow key={p.id} checked={fams.has(p.id)} onPress={() => toggle(fams, setFams, p.id)}>
                  <Avatar name={p.display_name} role="parent" size={30} />
                  <View style={{ flex: 1 }}><T style={{ fontSize: 14.5, fontFamily: F.semibold }}>{p.display_name}</T><T dim style={{ fontSize: 12 }}>{(p.children || []).map((c) => c.first_name).join(", ") || "No children yet"}</T></View>
                </CheckRow>
              ))}
            </ScrollArea>
          </View>
        ) : <T muted style={{ fontSize: 13 }}>No family logins yet. You can add one after enrolling.</T>}
      </Field>
      <Field label="Staff notes" hint="Visible to teachers and admins only."><Input value={v.notes} onChangeText={(x) => setV({ ...v, notes: x })} multiline maxLength={2000} placeholder="Allergies, learning support, pickup arrangements…" /></Field>
    </SheetFrame>
  );
}

function ClassForm({ c, onDone }: { c: any; onDone: () => void }) {
  const { close } = useSheet();
  const toast = useToast();
  const [teachers, setTeachers] = useState<User[] | null>(null);
  const [studs, setStuds] = useState<AStudent[] | null>(null);
  const [v, setV] = useState({ name: c ? c.name : "", subject: c ? c.subject : "", grade: c ? c.grade : 0, teacher_id: c ? c.teacher_id : null as number | null, room: c ? c.room : "", schedule: c ? c.schedule : "" });
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [allGrades, setAllGrades] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => {
    Promise.all([api<User[]>("/api/admin/users?role=teacher"), api<AStudent[]>("/api/admin/students")]).then(([t, st]) => {
      setTeachers(t); setStuds(st);
      if (c) setPicked(new Set(st.filter((x) => x.class_ids.includes(c.id)).map((x) => x.id)));
    }).catch((e) => toast(e.message, true));
  }, [c, toast]);
  const body = () => ({ ...v, student_ids: [...picked] });
  const shown = (studs || []).filter((st) => (allGrades || st.grade === v.grade || picked.has(st.id)) && (st.first_name + " " + st.last_name).toLowerCase().includes(q.toLowerCase()));
  return (
    <SheetFrame
      title={c ? `Edit ${c.name}` : "Create a class"}
      actions={[
        ...(c ? [{ label: "Delete", variant: "danger" as const, icon: "trash", onPress: async () => {
          if (!(await confirm(`Delete ${c.name}?`, "Its assignments, grades, attendance and class posts are removed. Students stay enrolled in the school.", "Delete class", true))) return;
          await api(`/api/admin/classes/${c.id}`, { method: "DELETE" }); close(); toast("Class deleted"); onDone();
          if (router.canGoBack()) router.back();
        } }] : []),
        { label: c ? "Save" : "Create class", variant: "aurora" as const, onPress: async () => {
          if (!v.name.trim()) throw new Error("Name the class.");
          if (c) await api(`/api/admin/classes/${c.id}`, { method: "PATCH", body: body() }); else await api("/api/admin/classes", { method: "POST", body: body() });
          close(); toast(c ? "Saved" : "Class created"); onDone();
        } },
      ]}
    >
      <Field label="Class name"><Input value={v.name} onChangeText={(x) => setV({ ...v, name: x })} maxLength={100} placeholder="e.g. Grade 5 Science" /></Field>
      <Field label="Subject"><Input value={v.subject} onChangeText={(x) => setV({ ...v, subject: x })} maxLength={60} placeholder="e.g. Science" /></Field>
      <Field label="Grade"><Select value={v.grade} onChange={(g) => setV({ ...v, grade: g })} options={Array.from({ length: 13 }, (_, g) => ({ value: g, label: f.grade(g) }))} /></Field>
      <Field label="Teacher">{teachers ? <Select value={v.teacher_id} onChange={(t) => setV({ ...v, teacher_id: t })} options={[{ value: null as number | null, label: "— None yet —" }, ...teachers.filter((t) => t.active).map((t) => ({ value: t.id as number | null, label: t.display_name }))]} /> : <Loading />}</Field>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Room"><Input value={v.room} onChangeText={(x) => setV({ ...v, room: x })} maxLength={40} /></Field></View>
        <View style={{ flex: 2 }}><Field label="Schedule"><Input value={v.schedule} onChangeText={(x) => setV({ ...v, schedule: x })} maxLength={80} placeholder="Mon · Wed · Fri — P2" /></Field></View>
      </View>
      <Field label={`Students${picked.size ? ` · ${picked.size}` : ""}`}>
        <Toggle label="Show all grades" value={allGrades} onChange={setAllGrades} />
        <SearchBox value={q} onChange={setQ} placeholder="Search students" />
        {studs == null ? <Loading /> : shown.length ? shown.map((st) => (
          <CheckRow key={st.id} checked={picked.has(st.id)} onPress={() => { const n = new Set(picked); n.has(st.id) ? n.delete(st.id) : n.add(st.id); setPicked(n); }}>
            <Avatar name={st.first_name + " " + st.last_name} role="student" size={30} />
            <View style={{ flex: 1 }}><T style={{ fontSize: 14.5, fontFamily: F.semibold }}>{st.first_name} {st.last_name}</T><T dim style={{ fontSize: 12 }}>{f.grade(st.grade)}</T></View>
          </CheckRow>
        )) : <T muted style={{ fontSize: 13 }}>No students in this grade yet.</T>}
      </Field>
    </SheetFrame>
  );
}

/* ───────── School settings ───────── */
export function SchoolScreen() {
  const { school } = useMe();
  const { reloadMe } = useAuth();
  const toast = useToast();
  const [v, setV] = useState({ name: school.name, motto: school.motto, country: school.country, city: school.city, timezone: school.timezone, language: school.language, quiet_start: school.quiet_start, quiet_end: school.quiet_end, copy_guardians: !!school.copy_guardians });
  const save = async () => {
    try {
      await api("/api/admin/school", { method: "PATCH", body: v });
      await reloadMe();
      toast("School settings saved");
    } catch (e: any) {
      toast(e.message, true);
    }
  };
  const hhmm = (x: string) => x.replace(/[^0-9:]/g, "").slice(0, 5);
  return (
    <Screen>
      <Card style={{ gap: 14 }}>
        <CardHead title="School profile" icon="school" />
        <Field label="School name"><Input value={v.name} onChangeText={(x) => setV({ ...v, name: x })} maxLength={120} /></Field>
        <Field label="Motto or welcome line"><Input value={v.motto} onChangeText={(x) => setV({ ...v, motto: x })} maxLength={200} /></Field>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}><Field label="Country"><Input value={v.country} onChangeText={(x) => setV({ ...v, country: x })} maxLength={80} /></Field></View>
          <View style={{ flex: 1 }}><Field label="City"><Input value={v.city} onChangeText={(x) => setV({ ...v, city: x })} maxLength={80} /></Field></View>
        </View>
        <Field label="Time zone"><Select value={v.timezone} onChange={(x) => setV({ ...v, timezone: x })} searchable options={(f.TIMEZONES.includes(v.timezone) ? f.TIMEZONES : [v.timezone, ...f.TIMEZONES]).map((z) => ({ value: z, label: z.replace(/_/g, " ") }))} /></Field>
        <Field label="Main language"><Select value={v.language} onChange={(x) => setV({ ...v, language: x })} options={langOptions} searchable /></Field>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}><Field label="Quiet hours start"><Input value={v.quiet_start} onChangeText={(x) => setV({ ...v, quiet_start: hhmm(x) })} placeholder="21:00" keyboardType="numbers-and-punctuation" /></Field></View>
          <View style={{ flex: 1 }}><Field label="Quiet hours end"><Input value={v.quiet_end} onChangeText={(x) => setV({ ...v, quiet_end: hhmm(x) })} placeholder="07:00" keyboardType="numbers-and-punctuation" /></Field></View>
        </View>
        <T dim style={{ fontSize: 12.5 }}>During quiet hours, everyone writing a message sees a gentle reminder that replies may come in the morning.</T>
        <Toggle label="Include families automatically" sub="In conversations between staff and students (grades 6–12)" value={v.copy_guardians} onChange={(x) => setV({ ...v, copy_guardians: x })} />
        <Btn label="Save settings" onPress={save} />
      </Card>
      <Card style={{ gap: 10 }}>
        <CardHead title="Sign-in link" icon="shield" />
        <T muted style={{ fontSize: 13.5 }}>Share one link with your whole community. Families, students, teachers and admins all sign in on the same page, and Meridian opens the right portal for each account.</T>
        <Label>Everyone</Label>
        <Text selectable style={{ color: C.text, fontFamily: F.mono, fontSize: 13 }}>{session.server}/login</Text>
      </Card>
    </Screen>
  );
}
