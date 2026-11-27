import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { useApi } from "@/lib/hooks";
import * as f from "@/lib/format";
import { Avatar, Btn, Card, CardHead, Divider, Empty, ErrorView, Field, haptic, Input, Label, Loading, Screen, Stat, Stats, T } from "@/components/ui";
import { confirm, DateField, SheetFrame, Select, useRun, useSheet, useToast } from "@/components/sheet";
import { useCompose } from "./Messages";
import { Icon } from "@/components/icons";
import { C, F } from "@/theme";

type Slot = {
  id: number; teacher_id: number; teacher_name: string; teacher_title: string; starts_at: string; minutes: number; mode: string; location: string;
  parent_id: number | null; parent_name: string | null; student_id: number | null; student_name: string | null; note: string; mine: boolean;
};
type Data = { slots: Slot[]; children: { id: number; name: string; teacher_ids: number[] }[] };

const byDay = (slots: Slot[]) => {
  const g: Slot[][] = [];
  slots.forEach((s) => {
    const k = f.parse(s.starts_at)!.toDateString();
    const last = g.find((x) => f.parse(x[0].starts_at)!.toDateString() === k);
    last ? last.push(s) : g.push([s]);
  });
  return g;
};

export function ConferencesScreen() {
  const { role, school } = useMe();
  const { data, error, reload } = useApi<Data>("/api/conferences");
  const toast = useToast();
  const run = useRun();
  const { open } = useSheet();
  const compose = useCompose();
  const tz = f.tz().replace(/_/g, " ");
  if (error) return <Screen><ErrorView error={error} onRetry={reload} /></Screen>;
  if (!data) return <Loading />;
  const { slots, children: kids } = data;

  if (role === "parent") {
    const mine = slots.filter((s) => s.mine);
    const openSlots = slots.filter((s) => !s.parent_id);
    const teachers: { id: number; name: string; title: string; slots: Slot[] }[] = [];
    openSlots.forEach((s) => {
      let t = teachers.find((x) => x.id === s.teacher_id);
      if (!t) teachers.push((t = { id: s.teacher_id, name: s.teacher_name, title: s.teacher_title, slots: [] }));
      t.slots.push(s);
    });
    return (
      <Screen onRefresh={reload}>
        <T muted style={{ fontSize: 13 }}>Book time with your children's teachers · shown in {tz}</T>
        <Card>
          <CardHead title="Your bookings" icon="check" />
          {mine.length ? mine.map((s, i) => (
            <View key={s.id}>
              {i > 0 && <Divider />}
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }}>
                <Text style={{ color: C.lime, fontFamily: F.displayBold, fontSize: 17, width: 70 }}>{f.time(s.starts_at)}</Text>
                <View style={{ flex: 1 }}>
                  <T style={{ fontFamily: F.semibold }}>{s.teacher_name} · about {s.student_name || ""}</T>
                  <T muted style={{ fontSize: 12.5 }}>{f.longDay(s.starts_at)}{f.atSchool(school, s.starts_at) ? " · " + f.atSchool(school, s.starts_at) : ""} · {s.mode}{s.location ? " · " + s.location : ""}</T>
                </View>
                <Btn small variant="danger" label="Cancel" onPress={run(async () => {
                  if (!(await confirm("Cancel this conference?", "The time opens up again for other families.", "Cancel booking", true))) return;
                  await api(`/api/conferences/${s.id}/cancel`, { method: "POST" });
                  toast("Booking cancelled");
                  await reload();
                })} />
              </View>
            </View>
          )) : <Empty icon="clock" title="No conferences booked yet" text="Pick an open time below." />}
        </Card>
        <Card style={{ gap: 14 }}>
          <CardHead title="Open times" icon="calendar" />
          {teachers.length ? teachers.map((t) => {
            const forKids = kids.filter((k) => k.teacher_ids.includes(t.id)).map((k) => k.name.split(" ")[0]);
            return (
              <View key={t.id} style={{ gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Avatar name={t.name} role="teacher" />
                  <View style={{ flex: 1 }}>
                    <T style={{ fontFamily: F.semibold }}>{t.name}</T>
                    <T muted style={{ fontSize: 12.5 }}>{t.title || ""} · teaches {forKids.join(" & ")}</T>
                  </View>
                </View>
                {byDay(t.slots).map((list) => (
                  <View key={list[0].id} style={{ gap: 8 }}>
                    <Label>{f.longDay(list[0].starts_at)}</Label>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                      {list.map((s) => (
                        <Pressable key={s.id} onPress={() => { haptic.tap(); open(<Book s={s} kids={kids} onDone={reload} />); }} style={({ pressed }) => ({ paddingHorizontal: 12, paddingVertical: 9, borderRadius: 14, backgroundColor: pressed ? "rgba(93,228,255,0.2)" : "rgba(93,228,255,0.08)", borderWidth: 1, borderColor: "rgba(93,228,255,0.3)", flexBasis: "47%", flexGrow: 1 })}>
                          <Text style={{ color: C.text, fontFamily: F.semibold, fontSize: 15 }}>{f.time(s.starts_at)}</Text>
                          <T dim style={{ fontSize: 11 }}>{f.atSchool(school, s.starts_at) ? f.atSchool(school, s.starts_at).replace(" at school", " school") + " · " : ""}{s.minutes}m · {s.mode}</T>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ))}
              </View>
            );
          }) : <Empty icon="clock" title="No open times right now" text="Teachers publish slots ahead of conference week. Check back soon or message them directly." />}
        </Card>
      </Screen>
    );
  }

  const teacherView = role === "teacher";
  const booked = slots.filter((s) => s.parent_id).length;
  return (
    <Screen onRefresh={reload}>
      <T muted style={{ fontSize: 13 }}>{teacherView ? "Publish times and see who's booked" : "All conference slots across the school"} · shown in {tz}</T>
      {teacherView && <Btn icon="plus" label="Publish slots" full onPress={() => open(<PublishSlots onDone={reload} />)} />}
      <Stats>
        <Stat label="Published" value={slots.length} sub="upcoming slots" color={C.cyan} />
        <Stat label="Booked" value={booked} sub={`${slots.length ? Math.round((100 * booked) / slots.length) : 0}% of slots`} color={C.lime} meter={slots.length ? (100 * booked) / slots.length : 0} />
      </Stats>
      {slots.length ? byDay(slots).map((list) => (
        <Card key={list[0].id}>
          <CardHead title={f.longDay(list[0].starts_at)} icon="calendar" />
          {list.map((s, i) => (
            <View key={s.id}>
              {i > 0 && <Divider />}
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 }}>
                <Text style={{ color: s.parent_id ? C.lime : C.text2, fontFamily: F.displayBold, fontSize: 16, width: 66 }}>{f.time(s.starts_at)}</Text>
                <View style={{ flex: 1 }}>
                  {s.parent_id ? <T style={{ fontFamily: F.semibold }}>{s.parent_name} · {s.student_name || ""}</T> : <T muted style={{ fontFamily: F.semibold }}>Open</T>}
                  <T dim style={{ fontSize: 12.5 }}>{f.atSchool(school, s.starts_at) ? f.atSchool(school, s.starts_at) + " · " : ""}{teacherView ? "" : s.teacher_name + " · "}{s.minutes} min · {s.mode}{s.location ? " · " + s.location : ""}{s.note ? ` · “${s.note}”` : ""}</T>
                </View>
                {s.parent_id && (
                  <Pressable accessibilityLabel="Message family" hitSlop={8} onPress={() => compose({ to: [s.parent_id!], student_id: s.student_id, subject: "Our conference" })}><Icon name="chat" size={19} color={C.violet} /></Pressable>
                )}
                <Pressable accessibilityLabel={s.parent_id ? "Cancel conference" : "Remove slot"} hitSlop={8} onPress={run(async () => {
                  const ok = await confirm(s.parent_id ? "Cancel this booked conference?" : "Remove this slot?", s.parent_id ? `${s.parent_name} will get a message asking them to pick another time.` : "Families won't be able to book it.", s.parent_id ? "Cancel conference" : "Remove", true);
                  if (!ok) return;
                  await api(`/api/conferences/${s.id}/cancel`, { method: "POST" });
                  toast(s.parent_id ? "Cancelled. The family has been told." : "Slot removed");
                  await reload();
                })}><Icon name="trash" size={18} color={C.text3} /></Pressable>
              </View>
            </View>
          ))}
        </Card>
      )) : <Card><Empty icon="clock" title="No slots yet" text={teacherView ? "Publish a block of times and families can book instantly." : "Teachers haven't published any slots yet."} /></Card>}
    </Screen>
  );
}

function Book({ s, kids, onDone }: { s: Slot; kids: Data["children"]; onDone: () => any }) {
  const { school } = useMe();
  const { close } = useSheet();
  const toast = useToast();
  const eligible = kids.filter((k) => k.teacher_ids.includes(s.teacher_id));
  const [sid, setSid] = useState<number | null>(eligible[0] ? eligible[0].id : null);
  const [note, setNote] = useState("");
  const at = f.atSchool(school, s.starts_at);
  return (
    <SheetFrame
      title={`Book ${f.time(s.starts_at)} with ${s.teacher_name}`}
      sub={`${f.longDay(s.starts_at)}${at ? " (" + at + ")" : ""} · ${s.minutes} minutes · ${s.mode}${s.location ? " · " + s.location : ""}`}
      actions={[{ label: "Book this time", variant: "aurora", icon: "check", onPress: async () => {
        if (!sid) throw new Error("Choose which child this is about.");
        await api(`/api/conferences/${s.id}/book`, { method: "POST", body: { student_id: sid, note } });
        close();
        toast("Booked! The teacher has been told.");
        onDone();
      } }]}
    >
      <Field label="About"><Select value={sid} onChange={setSid} options={eligible.map((k) => ({ value: k.id as number | null, label: k.name }))} /></Field>
      <Field label="What would you like to talk about? (optional)"><Input value={note} onChangeText={setNote} multiline maxLength={1000} placeholder="e.g. Reading progress, settling in, next steps" /></Field>
    </SheetFrame>
  );
}

function PublishSlots({ onDone }: { onDone: () => any }) {
  const { close } = useSheet();
  const toast = useToast();
  const d0 = new Date(Date.now() + 86400000);
  d0.setHours(15, 0, 0, 0);
  const [day, setDay] = useState(d0);
  const [t, setT] = useState(d0);
  const [v, setV] = useState({ count: "6", minutes: "15", gap: "5", mode: "In person", location: "" });
  const num = (k: keyof typeof v) => (x: string) => setV({ ...v, [k]: x.replace(/[^0-9]/g, "") });
  return (
    <SheetFrame
      title="Publish conference slots"
      sub={`Families book them instantly. You're entering times in ${f.tz().replace(/_/g, " ")}.`}
      actions={[{ label: "Publish", variant: "aurora", onPress: async () => {
        const start = new Date(day);
        start.setHours(t.getHours(), t.getMinutes(), 0, 0);
        await api("/api/conferences/slots", { method: "POST", body: { start: start.toISOString(), count: +v.count || 1, minutes: +v.minutes || 15, gap: +v.gap || 0, mode: v.mode, location: v.location } });
        close();
        toast("Slots published");
        onDone();
      } }]}
    >
      <View style={{ flexDirection: "row", gap: 16 }}>
        <Field label="Day"><DateField mode="date" value={day} onChange={setDay} /></Field>
        <Field label="First slot starts"><DateField mode="time" value={t} onChange={setT} /></Field>
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Slots"><Input value={v.count} onChangeText={num("count")} keyboardType="number-pad" /></Field></View>
        <View style={{ flex: 1 }}><Field label="Minutes"><Input value={v.minutes} onChangeText={num("minutes")} keyboardType="number-pad" /></Field></View>
        <View style={{ flex: 1 }}><Field label="Break"><Input value={v.gap} onChangeText={num("gap")} keyboardType="number-pad" /></Field></View>
      </View>
      <Field label="How"><Select value={v.mode} onChange={(m) => setV({ ...v, mode: m })} options={["In person", "Video call", "Phone"].map((m) => ({ value: m, label: m }))} /></Field>
      <Field label="Where / link"><Input value={v.location} onChangeText={(x) => setV({ ...v, location: x })} maxLength={140} placeholder="Room, or 'link shared in Messages'" /></Field>
    </SheetFrame>
  );
}
