import React, { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { useApi } from "@/lib/hooks";
import * as f from "@/lib/format";
import { Btn, Card, CardHead, Chip, Empty, ErrorView, Field, Input, Loading, Screen, T, Divider } from "@/components/ui";
import { confirm, DateField, SheetFrame, Select, useRun, useSheet, useToast } from "@/components/sheet";
import { Ev, EventRow } from "@/components/rows";
import { Icon } from "@/components/icons";
import { C } from "@/theme";

export function CalendarScreen() {
  const { role, school } = useMe();
  const { data, error, reload } = useApi<Ev[]>("/api/events");
  const toast = useToast();
  const run = useRun();
  const addEvent = useEventForm();
  const staff = role === "admin" || role === "teacher";
  const groups: [string, Ev[]][] = [];
  (data || []).forEach((e) => {
    const k = f.parse(e.starts_at)!.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const g = groups.find((x) => x[0] === k);
    g ? g[1].push(e) : groups.push([k, [e]]);
  });
  return (
    <Screen onRefresh={reload}>
      <T muted style={{ fontSize: 13 }}>Times shown in your time zone · {f.tz().replace(/_/g, " ")}</T>
      {staff && <Btn icon="plus" label="Add event" full onPress={() => addEvent({ onDone: reload })} />}
      {error ? <ErrorView error={error} onRetry={reload} /> : !data ? <Loading /> : groups.length ? groups.map(([month, list]) => (
        <Card key={month}>
          <CardHead title={month} icon="calendar" />
          {list.map((e, i) => (
            <View key={e.id}>
              {i > 0 && <Divider />}
              <EventRow e={e} school={school} weekday right={
                <View style={{ alignItems: "flex-end", gap: 8 }}>
                  {e.class_name ? <Chip label={e.class_name} tone="lime" style={{ maxWidth: 110 }} /> : <Chip label="School" tone="violet" />}
                  {e.can_delete && (
                    <Pressable accessibilityLabel="Delete event" hitSlop={10} onPress={run(async () => {
                      if (!(await confirm("Delete this event?", "It's removed from everyone's calendar.", "Delete", true))) return;
                      await api(`/api/events/${e.id}`, { method: "DELETE" });
                      toast("Event deleted");
                      await reload();
                    })}><Icon name="trash" size={17} color={C.text3} /></Pressable>
                  )}
                </View>
              } />
            </View>
          ))}
        </Card>
      )) : <Card><Empty icon="calendar" title="No upcoming events" /></Card>}
    </Screen>
  );
}

export function useEventForm() {
  const { open } = useSheet();
  return useCallback((o: { class_id?: number | null; onDone?: () => any } = {}) => open(<EventForm {...o} />), [open]);
}

function EventForm({ class_id = null, onDone }: { class_id?: number | null; onDone?: () => any }) {
  const { role } = useMe();
  const { close } = useSheet();
  const toast = useToast();
  const admin = role === "admin";
  const [classes, setClasses] = useState<{ id: number; name: string }[] | null>(null);
  const start = new Date(Date.now() + 86400000);
  start.setHours(15, 0, 0, 0);
  const [v, setV] = useState({ title: "", when: start, class_id: class_id as number | null, location: "", description: "" });
  useEffect(() => {
    api<{ id: number; name: string }[]>("/api/classes").then((c) => {
      setClasses(c);
      if (!admin && !class_id && c[0]) setV((x) => ({ ...x, class_id: c[0].id }));
    }).catch((e) => toast(e.message, true));
  }, [admin, class_id, toast]);
  const save = async () => {
    if (!admin && classes && !classes.length) throw new Error("You don't have any classes yet.");
    if (!v.title.trim()) throw new Error("Add a title, date and time.");
    await api("/api/events", { method: "POST", body: { title: v.title, description: v.description, location: v.location, starts_at: v.when.toISOString(), class_id: v.class_id } });
    close();
    toast("Event added");
    onDone && onDone();
  };
  return (
    <SheetFrame title="Add an event" sub={`Everyone sees it in their own time zone. You're entering ${f.tz().replace(/_/g, " ")} time.`} actions={[{ label: "Add event", variant: "aurora", onPress: save }]}>
      <Field label="Title"><Input value={v.title} onChangeText={(t) => setV({ ...v, title: t })} maxLength={140} /></Field>
      <Field label="Date & time"><DateField mode="datetime" value={v.when} onChange={(d) => setV({ ...v, when: d })} /></Field>
      <Field label="For">
        {classes ? <Select value={v.class_id} onChange={(c) => setV({ ...v, class_id: c })} options={[...(admin ? [{ value: null as number | null, label: "Whole school" }] : []), ...classes.map((c) => ({ value: c.id as number | null, label: c.name }))]} /> : <Loading />}
      </Field>
      <Field label="Location"><Input value={v.location} onChangeText={(t) => setV({ ...v, location: t })} maxLength={140} /></Field>
      <Field label="Details (optional)"><Input value={v.description} onChangeText={(t) => setV({ ...v, description: t })} multiline maxLength={4000} /></Field>
    </SheetFrame>
  );
}
