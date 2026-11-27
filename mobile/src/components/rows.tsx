/* Rows & cards shared by several screens (ported from app.js threadRows/eventRows/postRows/kidCard/taskRow) */
import React from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { C, F, scoreColor } from "@/theme";
import { Avatar, Chip, Chips, DateTile, Empty, KindIcon, List, Meter, Row, T, Btn, s } from "./ui";
import { Icon } from "./icons";
import { Rich } from "./sheet";
import * as f from "@/lib/format";
import type { School } from "@/lib/format";

export type Member = { id: number; name: string; role: string; title?: string; language?: string; last_read_at?: string };
export type Thread = {
  id: number; subject: string; kind: string; student_id: number | null; updated_at: string; unread: number;
  last: { body: string; created_at: string; sender_id: number; sender_name: string } | null; members: Member[]; student_name: string | null;
};

export function ThreadIcon({ t }: { t: Thread }) {
  if (["attendance", "progress", "conference"].includes(t.kind)) return <KindIcon kind={t.kind as any} size={42} />;
  const m = t.members.slice(0, 2);
  if (m.length < 2) return <Avatar name={m[0] ? m[0].name : "?"} role={m[0] ? m[0].role : ""} size={42} />;
  return (
    <View style={{ width: 42, height: 42 }}>
      <View style={{ position: "absolute", top: -2, left: -4 }}><Avatar name={m[0].name} role={m[0].role} size={28} /></View>
      <View style={{ position: "absolute", bottom: -4, right: -4, borderRadius: 16, borderWidth: 2, borderColor: C.panel }}><Avatar name={m[1].name} role={m[1].role} size={28} /></View>
    </View>
  );
}

export function ThreadRow({ t, meId }: { t: Thread; meId: number }) {
  const who = t.members.map((m) => m.name).join(", ") || "Just you";
  return (
    <Pressable onPress={() => router.push(`/thread/${t.id}`)} style={({ pressed }) => ({ flexDirection: "row", gap: 12, paddingVertical: 11, opacity: pressed ? 0.6 : 1 })}>
      <ThreadIcon t={t} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <T style={{ flex: 1, fontFamily: t.unread ? F.bold : F.semibold, fontSize: 15 }} numberOfLines={1}>{who}</T>
          <T dim style={{ fontSize: 11.5, fontFamily: F.mono }}>{f.ago(t.last ? t.last.created_at : t.updated_at)}</T>
        </View>
        <T style={{ fontSize: 13.5, color: t.unread ? C.text : C.text2, fontFamily: F.medium }} numberOfLines={1}>{t.subject}</T>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <T dim style={{ flex: 1, fontSize: 13 }} numberOfLines={1}>
            {t.last && t.last.sender_id === meId ? "You: " : ""}{f.plain(t.last ? t.last.body : "")}
          </T>
          {t.unread > 0 && (
            <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: C.cyan, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: C.bg, fontFamily: F.bold, fontSize: 11 }}>{t.unread}</Text>
            </View>
          )}
        </View>
      </View>
    </Pressable>
  );
}

export function ThreadList({ threads, meId }: { threads: Thread[]; meId: number }) {
  return <List items={threads} render={(t) => <ThreadRow t={t} meId={meId} />} empty={<Empty icon="chat" title="No conversations yet" text="Start one any time from Messages." />} />;
}

export type Ev = { id: number; title: string; description: string; starts_at: string; location: string; class_id: number | null; class_name: string | null; can_delete: boolean };

export function EventRow({ e, school, weekday, right }: { e: Ev; school: School; weekday?: boolean; right?: React.ReactNode }) {
  const d = f.parse(e.starts_at)!;
  return (
    <Row
      left={<DateTile big={d.getDate()} small={weekday ? d.toLocaleString(undefined, { weekday: "short" }) : f.monthShort(d)} />}
      title={e.title}
      sub={(weekday ? f.whenT(school, e.starts_at) : f.when(school, e.starts_at)) + (e.location ? " · " + e.location : "") + (weekday && e.description ? " · " + e.description : "")}
      subLines={3}
      right={right ?? (e.class_name ? <Chip label={e.class_name} tone="lime" style={{ maxWidth: 110 }} /> : null)}
    />
  );
}

export function EventList({ events, school, max = 5 }: { events: Ev[]; school: School; max?: number }) {
  return <List items={events.slice(0, max)} render={(e) => <EventRow e={e} school={school} />} empty={<Empty icon="calendar" title="Nothing scheduled" text="Upcoming events will appear here." />} />;
}

export type Post = {
  id: number; scope: "school" | "grade" | "class"; class_id: number | null; class_name: string | null; grade: number | null; audience: string;
  title: string; body: string; urgent: number; require_ack: number; pinned: number; created_at: string; author_id: number;
  author_name: string | null; author_title: string | null; author_role: string | null;
  acked?: boolean; needs_my_ack?: boolean; ack_count?: number; ack_total?: number; can_delete: boolean;
};

export function ScopeChip({ p }: { p: Post }) {
  return p.scope === "school" ? <Chip label="Whole school" tone="violet" icon="school" />
    : p.scope === "grade" ? <Chip label={f.grade(p.grade!)} tone="cyan" />
      : <Chip label={p.class_name || "Class"} tone="lime" />;
}

export function PostRow({ p, onPress }: { p: Post; onPress?: () => void }) {
  return (
    <Row
      onPress={onPress || (() => router.push("/posts"))}
      left={<KindIcon kind={p.urgent ? "alert" : "megaphone"} />}
      title={p.title}
      sub={`${p.author_name || "School"} · ${f.ago(p.created_at)}`}
      right={p.ack_total != null ? <AckMeter p={p} short /> : <ScopeChip p={p} />}
    />
  );
}

export function AckMeter({ p, short }: { p: Post; short?: boolean }) {
  const v = p.ack_total ? (100 * (p.ack_count || 0)) / p.ack_total : 0;
  return (
    <View style={{ width: short ? 64 : 150 }}>
      <T dim style={{ fontSize: 11.5, fontFamily: F.mono }}>{p.ack_count}/{p.ack_total}{short ? "" : " families"}</T>
      <Meter value={v} color={C.lime} />
    </View>
  );
}

export function PostCard({ p, role, onAck, onDelete }: { p: Post; role: string; onAck?: () => void; onDelete?: () => void }) {
  return (
    <View style={[s.card, { padding: 16, gap: 10, borderColor: p.urgent ? "rgba(255,107,129,0.4)" : p.pinned ? "rgba(255,197,107,0.35)" : C.line }]}>
      <Chips>
        <ScopeChip p={p} />
        {!!p.urgent && <Chip label="Urgent" tone="rose" icon="alert" />}
        {!!p.pinned && <Chip label="Pinned" tone="amber" icon="pin" />}
        {p.audience !== "all" && <Chip label={p.audience === "parents" ? "Families only" : "Staff only"} />}
        {!!p.require_ack && role !== "student" && <Chip label="Acknowledgement requested" tone="cyan" icon="check" />}
      </Chips>
      <Text style={{ color: C.text, fontFamily: F.display, fontSize: 19, letterSpacing: -0.4 }}>{p.title}</Text>
      {!!p.body && <Rich body={p.body} style={{ color: C.text2, fontSize: 15 }} />}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Avatar name={p.author_name || "School"} role={p.author_role || ""} size={26} />
        <T dim style={{ flex: 1, fontSize: 12.5 }} numberOfLines={2}>
          <Text style={{ color: C.text2, fontFamily: F.semibold }}>{p.author_name || "School"}</Text>
          {p.author_title ? " · " + p.author_title : ""} · {f.ago(p.created_at)}
        </T>
        {p.can_delete && onDelete && (
          <Pressable accessibilityLabel="Delete" hitSlop={10} onPress={onDelete}><Icon name="trash" size={18} color={C.text3} /></Pressable>
        )}
      </View>
      {!!p.require_ack && role === "parent" && (p.acked ? <Chip label="Acknowledged" tone="lime" icon="check" /> : <Btn label="Acknowledge" icon="check" onPress={onAck} full />)}
      {p.ack_total != null && <AckMeter p={p} />}
    </View>
  );
}

export type Kid = {
  id: number; name: string; first_name: string; grade: number; average: number | null; attendance_rate: number | null;
  attendance: { day: string; status: string; note: string; class_name: string }[];
  classes: { id: number; name: string; average: number | null; teacher_id: number | null; teacher_name: string | null }[];
};
const KID_COLORS = [C.cyan, C.pink, C.lime, C.amber];

export function KidCard({ k, i }: { k: Kid; i: number }) {
  const col = KID_COLORS[i % 4];
  return (
    <Pressable onPress={() => router.push(`/student/${k.id}`)} style={({ pressed }) => [s.card, { padding: 16, gap: 14, opacity: pressed ? 0.8 : 1, borderTopColor: col + "88", borderTopWidth: 2 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar name={k.name} role="student" size={48} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.text, fontFamily: F.display, fontSize: 19 }}>{k.name}</Text>
          <T muted style={{ fontSize: 13 }}>{f.grade(k.grade)} · {f.plural(k.classes.length, "class", "classes")}</T>
        </View>
        <Icon name="chevron" size={18} color={C.text3} />
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[[f.pct(k.average), "Average", scoreColor(k.average)], [f.pct(k.attendance_rate), "Attendance · 30d", C.text], [String(k.attendance.filter((a) => a.status !== "present").length), "Absences/lates", C.text]].map(([v, l, c]) => (
          <View key={l} style={{ flex: 1, padding: 10, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.04)" }}>
            <Text style={{ color: c, fontFamily: F.displayBold, fontSize: 20 }}>{v}</Text>
            <T dim style={{ fontSize: 11 }}>{l}</T>
          </View>
        ))}
      </View>
      <View style={{ gap: 6 }}>
        {k.classes.slice(0, 4).map((c) => (
          <View key={c.id} style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <T muted style={{ fontSize: 13.5, flex: 1 }} numberOfLines={1}>{c.name}</T>
            <T style={{ fontSize: 13.5, fontFamily: F.semibold, color: scoreColor(c.average) }}>{f.pct(c.average)}</T>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

export type Task = {
  id: number; title: string; category: string; due_date: string; max_points: number; description?: string; class_id: number;
  class_name: string; score: number | null; comment: string | null; status: "graded" | "upcoming" | "awaiting";
};

export function DueChip({ day }: { day: string }) {
  if (!day) return <Chip label="No due date" />;
  const n = f.daysUntil(day);
  if (n < 0) return <Chip label={`${-n}d ago`} />;
  if (n === 0) return <Chip label="Due today" tone="rose" />;
  if (n === 1) return <Chip label="Tomorrow" tone="rose" />;
  return <Chip label={`In ${n} days`} tone={n <= 3 ? "amber" : "cyan"} />;
}

export function TaskRow({ a }: { a: Task }) {
  const d = a.due_date ? f.parse(a.due_date) : null;
  const p = f.pctOf(a.score, a.max_points);
  return (
    <Row
      left={<DateTile big={d ? d.getDate() : "—"} small={d ? f.monthShort(d) : ""} hot={!!d && f.daysUntil(a.due_date) <= 1 && a.status === "upcoming"} />}
      title={a.title}
      sub={`${a.class_name} · ${a.category} · ${+a.max_points} pts${a.comment ? ` · “${a.comment}”` : ""}`}
      right={
        a.status === "graded" ? (
          <View style={{ alignItems: "flex-end" }}>
            <Text style={{ color: scoreColor(p), fontFamily: F.displayBold, fontSize: 19 }}>{Math.round(p!)}%</Text>
            <T dim style={{ fontSize: 11, fontFamily: F.mono }}>{+a.score!}/{+a.max_points}</T>
          </View>
        ) : a.status === "awaiting" ? <Chip label="Waiting for grade" tone="violet" /> : <DueChip day={a.due_date} />
      }
    />
  );
}
