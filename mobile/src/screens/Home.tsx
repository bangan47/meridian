import React from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { api } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { useApi } from "@/lib/hooks";
import * as f from "@/lib/format";
import { classesHref, postsHref } from "@/lib/nav";
import { Bars, Btn, Card, CardHead, Chip, DateTile, Empty, ErrorView, GradText, KindIcon, Label, List, Loading, PlusBtn, Row, Screen, Stat, Stats, T, s } from "@/components/ui";
import { useRun, useToast } from "@/components/sheet";
import { EventList, Kid, KidCard, Post, PostRow, Task, TaskRow, Thread, ThreadList, Ev } from "@/components/rows";
import { useCompose } from "./Messages";
import { useNewPost } from "./Posts";
import { useAdminForms } from "./Admin";
import { Icon } from "@/components/icons";
import { C, F, scoreColor } from "@/theme";

type Slot = { id: number; starts_at: string; mode: string; teacher_name: string; parent_name: string; student_name: string | null; note: string };
type Dash = {
  unread: number; threads: Thread[]; posts: Post[]; events: Ev[];
  children?: Kid[]; conferences?: Slot[]; pending_acks?: Post[];
  classes?: { id: number; name: string; grade: number; schedule: string; student_count: number; attendance_taken_today: boolean }[];
  stats?: any; profile?: Kid & { first_name: string }; due?: Task[]; recent?: Task[];
};

export function HomeScreen() {
  const { me, role } = useMe();
  const { data, error, reload } = useApi<Dash>("/api/dashboard");
  const { refreshPulse } = useAuth();
  const compose = useCompose();
  const newPost = useNewPost();
  const onRefresh = async () => { await reload(); await refreshPulse(); };
  const right = role === "admin"
    ? <PlusBtn label="New announcement" icon="megaphone" onPress={() => newPost({ onDone: reload })} />
    : <PlusBtn label={role === "teacher" ? "New message" : "Message a teacher"} icon="edit" onPress={() => compose()} />;
  const title = role === "admin" ? "Overview" : "Home";
  if (error) return <Screen largeHeader title={title} onRefresh={onRefresh}><ErrorView error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen largeHeader title={title} right={right}><Loading /></Screen>;
  return (
    <Screen largeHeader title={title} sub={me.school.name} right={right} onRefresh={onRefresh}>
      {role === "parent" ? <Parent d={data} reload={onRefresh} /> : role === "teacher" ? <Teacher d={data} reload={reload} /> : role === "student" ? <Student d={data} /> : <Admin d={data} reload={reload} />}
    </Screen>
  );
}

function Hello({ name, line, children }: { name: string; line?: string; children?: React.ReactNode }) {
  return (
    <View style={{ gap: 4, paddingVertical: 6 }}>
      <Text style={{ color: C.text2, fontFamily: F.display, fontSize: 22, letterSpacing: -0.6 }}>{f.greeting()},</Text>
      <GradText size={40}>{f.firstName(name) + "."}</GradText>
      {!!line && <T muted style={{ fontSize: 14 }}>{line}</T>}
      {children && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>{children}</View>}
    </View>
  );
}

/* ───────── parent ───────── */
function Parent({ d, reload }: { d: Dash; reload: () => Promise<any> }) {
  const { me, school } = useMe();
  const toast = useToast();
  const run = useRun();
  const kids = d.children || [];
  return (
    <>
      <Hello name={me.display_name} line={kids.map((c) => `${c.first_name} · ${f.grade(c.grade)}`).join("  ·  ") || "No children are linked to your account yet. Ask the school office."}>
        {d.unread > 0 && <Btn small variant="white" icon="chat" label={`${d.unread} unread message${d.unread > 1 ? "s" : ""}`} onPress={() => router.push("/messages")} />}
        <Btn small variant="ghost" icon="clock" label="Book a conference" onPress={() => router.push("/conferences")} />
      </Hello>
      {(d.pending_acks || []).map((p) => (
        <View key={p.id} style={[s.card, { padding: 14, flexDirection: "row", gap: 12, alignItems: "center", borderColor: "rgba(255,197,107,0.4)", backgroundColor: "rgba(255,197,107,0.07)" }]}>
          <Icon name="alert" size={20} color={C.amber} />
          <View style={{ flex: 1 }}>
            <T style={{ fontFamily: F.semibold }} numberOfLines={2}>{p.title}</T>
            <T muted style={{ fontSize: 12.5 }}>{p.author_name || "School"} · needs your acknowledgement</T>
          </View>
          <Btn small variant="white" label="Acknowledge" onPress={run(async () => { await api(`/api/posts/${p.id}/ack`, { method: "POST" }); toast("Thank you, acknowledged."); await reload(); })} />
        </View>
      ))}
      {kids.map((k, i) => <KidCard key={k.id} k={k} i={i} />)}
      <Card>
        <CardHead title="Messages" icon="chat" action="All" onAction={() => router.push("/messages")} />
        <ThreadList threads={d.threads} meId={me.id} />
      </Card>
      <Card>
        <CardHead title="Coming up" icon="calendar" action="Calendar" onAction={() => router.push("/calendar")} />
        {(d.conferences || []).map((c) => (
          <Row key={c.id} onPress={() => router.push("/conferences")} left={<KindIcon kind="conference" />} title={`Conference with ${c.teacher_name}`} sub={`${f.when(school, c.starts_at)} · ${c.mode}`} />
        ))}
        <EventList events={d.events} school={school} max={4} />
      </Card>
      <Card>
        <CardHead title="Latest announcements" icon="megaphone" action="See all" onAction={() => router.push("/posts")} />
        <List items={d.posts.slice(0, 4)} render={(p) => <PostRow p={p} onPress={() => router.push("/posts")} />} empty={<Empty icon="megaphone" title="No announcements yet" />} />
      </Card>
    </>
  );
}

/* ───────── teacher ───────── */
function Teacher({ d, reload }: { d: Dash; reload: () => Promise<any> }) {
  const { me, school } = useMe();
  const newPost = useNewPost();
  const st = d.stats;
  const classes = d.classes || [];
  const reach = st.families ? Math.round((100 * st.families_reached) / st.families) : 0;
  return (
    <>
      <Hello name={me.display_name} line={`${f.plural(classes.length, "class", "classes")} · ${st.students} students · ${st.families} families`}>
        {classes.filter((c) => !c.attendance_taken_today).slice(0, 2).map((c) => (
          <Btn key={c.id} small variant="white" icon="check" label={`Attendance · ${c.name}`} onPress={() => router.push(`/class/${c.id}?tab=attendance`)} />
        ))}
        <Btn small variant="ghost" icon="megaphone" label="Post to a class" onPress={() => newPost({ onDone: reload })} />
      </Hello>
      <Stats>
        <Stat label="Unread" value={d.unread} sub="messages waiting" color={C.cyan} />
        <Stat label="Students" value={st.students} sub={`across ${classes.length} classes`} color={C.violet} />
        <Stat label="Families reached" value={`${reach}%`} sub={`${st.families_reached} of ${st.families} have a thread with you`} color={C.lime} meter={reach} />
        <Stat label="Conferences" value={(d.conferences || []).length} sub="booked & upcoming" color={C.amber} />
      </Stats>
      <Card>
        <CardHead title="Today's classes" icon="book" action="All" onAction={() => router.push("/classes")} />
        <List
          items={classes}
          render={(c) => (
            <Row onPress={() => router.push(`/class/${c.id}`)} left={<DateTile big={f.gradeShort(c.grade)} small={c.grade === 0 ? "K" : "Gr"} />} title={c.name} sub={`${c.schedule || ""} · ${c.student_count} students`}
              right={c.attendance_taken_today ? <Chip label="Done" tone="lime" icon="check" /> : <Btn small variant="soft" label="Attendance" onPress={() => router.push(`/class/${c.id}?tab=attendance`)} />} />
          )}
          empty={<Empty icon="book" title="No classes yet" text="Your administrator assigns classes." />}
        />
      </Card>
      <Card>
        <CardHead title="Messages" icon="chat" action="Inbox" onAction={() => router.push("/messages")} />
        <ThreadList threads={d.threads} meId={me.id} />
      </Card>
      <Card>
        <CardHead title="Upcoming conferences" icon="clock" action="Manage" onAction={() => router.push("/conferences")} />
        <List items={(d.conferences || []).slice(0, 5)} render={(c) => (
          <Row left={<KindIcon kind="conference" />} title={`${c.parent_name} · ${c.student_name || ""}`} sub={`${f.when(school, c.starts_at)} · ${c.mode}${c.note ? " · “" + c.note + "”" : ""}`} />
        )} empty={<Empty icon="clock" title="No bookings yet" text="Publish slots so families can book." />} />
      </Card>
      <Card>
        <CardHead title="Coming up" icon="calendar" action="Calendar" onAction={() => router.push("/calendar")} />
        <EventList events={d.events} school={school} />
      </Card>
    </>
  );
}

/* ───────── student ───────── */
function Student({ d }: { d: Dash }) {
  const { me, school } = useMe();
  const p = d.profile;
  if (!p) return <Card><Empty icon="child" title="Your login isn't linked to a student record" text="Ask your school office to fix this." /></Card>;
  const due = d.due || [];
  const week = due.filter((a) => a.due_date && f.daysUntil(a.due_date) <= 7).length;
  return (
    <>
      <Hello name={p.first_name} line={`${f.grade(p.grade)} · ${f.plural(p.classes.length, "class", "classes")}${week ? ` · ${f.plural(week, "thing")} due this week` : " · nothing due this week"}`}>
        {d.unread > 0 && <Btn small variant="white" icon="chat" label={`${d.unread} unread message${d.unread > 1 ? "s" : ""}`} onPress={() => router.push("/messages")} />}
        <Btn small variant="ghost" icon="book" label="Open my planner" onPress={() => router.push("/planner")} />
      </Hello>
      <Stats>
        <Stat label="Average" value={f.pct(p.average)} sub="across all classes" color={C.cyan} valueColor={scoreColor(p.average)} />
        <Stat label="Attendance · 30d" value={f.pct(p.attendance_rate)} sub="present or late" color={C.lime} />
        <Stat label="Due this week" value={week} sub={`${due.length} upcoming in total`} color={C.amber} />
        <Stat label="Unread" value={d.unread} sub="messages from teachers" color={C.violet} />
      </Stats>
      <Card>
        <CardHead title="Due soon" icon="clock" action="Planner" onAction={() => router.push("/planner")} />
        <List items={due} render={(a) => <TaskRow a={a} />} empty={<Empty icon="check" title="You're all caught up" text="Nothing is due right now." />} />
      </Card>
      <Card>
        <CardHead title="Recent grades" icon="chart" action="All grades" onAction={() => router.push("/grades")} />
        <List items={d.recent || []} render={(a) => <TaskRow a={a} />} empty={<Empty icon="chart" title="No grades yet" />} />
      </Card>
      <Card>
        <CardHead title="Messages" icon="chat" action="Inbox" onAction={() => router.push("/messages")} />
        <ThreadList threads={d.threads} meId={me.id} />
      </Card>
      <Card>
        <CardHead title="Coming up" icon="calendar" action="Calendar" onAction={() => router.push("/calendar")} />
        <EventList events={d.events} school={school} />
      </Card>
      <Card>
        <CardHead title="Announcements" icon="megaphone" action="See all" onAction={() => router.push("/announcements")} />
        <List items={d.posts.slice(0, 4)} render={(p) => <PostRow p={p} onPress={() => router.push("/announcements")} />} empty={<Empty icon="megaphone" title="No announcements yet" />} />
      </Card>
    </>
  );
}

/* ───────── admin ───────── */
function Admin({ d, reload }: { d: Dash; reload: () => Promise<any> }) {
  const { me, school, role } = useMe();
  const newPost = useNewPost();
  const forms = useAdminForms(reload);
  const st = d.stats;
  const act = st.parents ? Math.round((100 * st.parents_active) / st.parents) : 0;
  const days: { l: string; v: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const dt = new Date(Date.now() - i * 86400000);
    const key = dt.toISOString().slice(0, 10);
    const hit = st.messages_by_day.find((m: any) => m.day === key);
    days.push({ l: i % 3 ? "" : dt.toLocaleDateString(undefined, { day: "numeric", month: "short" }), v: hit ? hit.n : 0 });
  }
  const grades = Array.from({ length: 13 }, (_, g) => ({ l: f.gradeShort(g), v: (st.by_grade.find((x: any) => x.grade === g) || { n: 0 }).n }));
  const fresh = st.students === 0 && st.teachers === 0;
  const quick: [string, string, string, () => void][] = [
    ["book", "Add a teacher", "Creates their login", () => forms.user("teacher")],
    ["users", "Add a family", "Parent login + children", () => forms.user("parent")],
    ["child", "Enroll a student", "Any grade, K–12", () => forms.student()],
    ["key", "Student login", "Grades 6–12", () => forms.user("student")],
    ["school", "Create a class", "Teacher + roster", () => forms.klass()],
    ["megaphone", "Announcement", "School, grade or class", () => newPost({ onDone: reload })],
  ];
  return (
    <>
      <Hello name={me.display_name} line={school.motto || "Here's how your school community is connecting this week."} />
      {fresh && (
        <Card style={{ gap: 10 }}>
          <CardHead title="Get your school started" icon="spark" />
          {[["Create your school", "Done. You're its first administrator.", true, null],
            ["Add your teachers", "Meridian creates each login and a temporary password.", st.teachers > 0, () => forms.user("teacher")],
            ["Enroll students", "Any grade from K to 12.", st.students > 0, () => forms.student()],
            ["Build classes", "Assign a teacher and enroll students.", st.classes > 0, () => forms.klass()],
            ["Invite families", "Create parent logins linked to their children.", st.parents > 0, () => forms.user("parent")]].map(([t, sub, done, fn]: any) => (
            <Row key={t} left={<View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: done ? C.lime : "transparent", borderWidth: 1.5, borderColor: done ? C.lime : C.line2, alignItems: "center", justifyContent: "center" }}>{done && <Icon name="check" size={14} color={C.bg} width={2.6} />}</View>}
              title={t} sub={sub} right={fn && !done ? <Btn small variant="soft" label="Add" onPress={fn} /> : null} />
          ))}
        </Card>
      )}
      <Stats>
        <Stat label="Students" value={st.students} sub={`${st.classes} classes · K–12`} color={C.cyan} />
        <Stat label="Teachers" value={st.teachers} sub="active staff accounts" color={C.violet} />
        <Stat label="Families active" value={`${act}%`} sub={`${st.parents_active} of ${st.parents} have signed in`} color={C.lime} meter={act} />
        <Stat label="Student logins" value={st.student_logins} sub={`of ${st.students_eligible} in grades 6–12`} color={C.pink} meter={st.students_eligible ? (100 * st.student_logins) / st.students_eligible : 0} />
        <Stat label="Attendance · 7d" value={f.pct(st.attendance_rate)} sub="present or late" color={C.amber} />
        <Stat label="Messages · 7d" value={st.messages_week} sub={`${st.conferences_booked} conferences booked`} color={C.pink} />
      </Stats>
      <Card>
        <CardHead title="Messages per day" icon="chat" right={<Label>Last 14 days</Label>} />
        <Bars data={days} />
      </Card>
      <Card>
        <CardHead title="Students by grade" icon="child" right={<Label>K → 12</Label>} />
        <Bars data={grades} color={C.pink} />
      </Card>
      <Card>
        <CardHead title="Quick actions" icon="spark" />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 6 }}>
          {quick.map(([ic, t, sub, fn]) => (
            <Pressable key={t} onPress={fn} style={({ pressed }) => ({ flexBasis: "47%", flexGrow: 1, padding: 12, borderRadius: 16, backgroundColor: pressed ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.04)", borderWidth: 1, borderColor: C.line, gap: 6 })}>
              <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: "rgba(155,140,255,0.14)", alignItems: "center", justifyContent: "center" }}><Icon name={ic as any} size={18} color={C.violet} /></View>
              <T style={{ fontFamily: F.semibold, fontSize: 14 }}>{t}</T>
              <T dim style={{ fontSize: 12 }}>{sub}</T>
            </Pressable>
          ))}
        </View>
      </Card>
      <Card>
        <CardHead title="Recent announcements" icon="megaphone" action="All" onAction={() => router.push(postsHref(role))} />
        <List items={d.posts.slice(0, 5)} render={(p) => <PostRow p={p} onPress={() => router.push(postsHref(role))} />} empty={<Empty icon="megaphone" title="No announcements yet" />} />
      </Card>
      <Card>
        <CardHead title="Coming up" icon="calendar" action="Calendar" onAction={() => router.push("/calendar")} />
        <EventList events={d.events} school={school} />
      </Card>
      <Btn variant="ghost" icon="book" label="All classes" full onPress={() => router.push(classesHref(role))} />
    </>
  );
}
