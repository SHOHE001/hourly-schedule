"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { halfHourSlots, utcIsoToJstHm } from "@/lib/date";
import { dayDialog, useDayDialogState } from "@/components/dayDialogStore";
import { createEventAction, updateEventAction } from "@/app/day/actions";
import type { CalendarSummary } from "@/lib/types";

const LS_LAST_CAL = "schedule:lastCalendarId";

export function EventDialog() {
  const state = useDayDialogState();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [startHm, setStartHm] = useState("09:00");
  const [endHm, setEndHm] = useState("10:00");
  const [calendarId, setCalendarId] = useState<string>("");

  // open に合わせてフォーム初期化
  useEffect(() => {
    if (!state.open) return;
    setError(null);
    if (state.mode === "new") {
      setSummary("");
      setDescription("");
      setStartHm(state.startHm);
      setEndHm(state.endHm);
      // localStorage 既定
      const last =
        typeof window !== "undefined" ? localStorage.getItem(LS_LAST_CAL) : null;
      const primary = state.calendars.find((c) => c.primary);
      const fallback = primary?.id ?? state.calendars[0]?.id ?? "";
      const exists = last && state.calendars.some((c) => c.id === last);
      setCalendarId(exists ? (last as string) : fallback);
    } else {
      const e = state.event;
      setSummary(e.summary);
      setDescription(e.description ?? "");
      setStartHm(utcIsoToJstHm(e.startIso));
      setEndHm(utcIsoToJstHm(e.endIso));
      setCalendarId(e.calendarId);
    }
  }, [state]);

  if (!state.open) return null;

  const { date, calendars } = state;
  const slots = halfHourSlots();

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const input = {
        calendarId,
        summary,
        description,
        date,
        startHm,
        endHm,
      };
      const res =
        state.mode === "new"
          ? await createEventAction(input)
          : await updateEventAction(state.event.calendarId, state.event.id, input);
      if (!res.ok) {
        setError(res.error);
        if (res.needReauth) {
          // 数秒後に / へ
          setTimeout(() => router.push("/"), 1200);
        }
        return;
      }
      if (typeof window !== "undefined") {
        localStorage.setItem(LS_LAST_CAL, calendarId);
      }
      dayDialog.close();
      router.refresh();
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) dayDialog.close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {state.mode === "new" ? "予定を追加" : "予定を編集"}
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="ev-title">タイトル</Label>
            <Input
              id="ev-title"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="例: チームミーティング"
              autoFocus
            />
          </div>

          <div className="grid gap-1.5">
            <Label>日付</Label>
            <Input value={date} disabled readOnly />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>開始</Label>
              <Select value={startHm} onValueChange={setStartHm}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {slots.map((s) => (
                    <SelectItem key={`s-${s}`} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>終了</Label>
              <Select value={endHm} onValueChange={setEndHm}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {slots.map((s) => (
                    <SelectItem key={`e-${s}`} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label>カレンダー</Label>
            <CalendarSelect
              calendars={calendars}
              value={calendarId}
              onChange={setCalendarId}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="ev-desc">説明</Label>
            <Textarea
              id="ev-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="任意"
              rows={3}
            />
          </div>

          {error && (
            <div className="text-sm text-destructive">{error}</div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => dayDialog.close()} disabled={pending}>
            キャンセル
          </Button>
          <Button onClick={submit} disabled={pending || !summary.trim() || !calendarId}>
            {pending ? "保存中..." : "保存"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CalendarSelect({
  calendars,
  value,
  onChange,
}: {
  calendars: CalendarSummary[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger>
        <SelectValue placeholder="カレンダーを選択" />
      </SelectTrigger>
      <SelectContent>
        {calendars.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            <span className="inline-flex items-center gap-2">
              <span
                className="inline-block h-3 w-3 rounded-sm"
                style={{ backgroundColor: c.backgroundColor ?? "#4f46e5" }}
              />
              {c.summary}
              {c.primary && (
                <span className="text-xs text-muted-foreground">(primary)</span>
              )}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
