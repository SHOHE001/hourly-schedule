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
import { shiftYmd, utcIsoToJstHm } from "@/lib/date";
import { dayDialog, useDayDialogState } from "@/components/dayDialogStore";
import {
  createEventAction,
  deleteEventAction,
  propagateColorByTplIdAction,
  updateEventAction,
} from "@/app/day/actions";
import type {
  CalendarSummary,
  RecurrenceByDay,
  RecurrenceFreq,
  RecurrenceInput,
} from "@/lib/types";
import { EVENT_COLORS } from "@/lib/eventColors";
import { cn } from "@/lib/utils";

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
  // null = カレンダー既定色 / "1"..."11" = GCal の event colorId
  const [colorId, setColorId] = useState<string | null>(null);
  // テンプレ由来の予定 (tplId あり) なら、同テンプレ由来の全予定に色を反映するか
  const [propagateColor, setPropagateColor] = useState(true);

  // 繰り返し (新規モードのみ)
  const [recFreq, setRecFreq] = useState<RecurrenceFreqOrNone>("NONE");
  const [recByDay, setRecByDay] = useState<RecurrenceByDay[]>([]);
  const [recEndKind, setRecEndKind] = useState<"none" | "count" | "until">("none");
  const [recCount, setRecCount] = useState<string>("10");
  const [recUntilYmd, setRecUntilYmd] = useState<string>("");

  // 削除フロー (編集モードのみ使用)
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // open に合わせてフォーム初期化
  useEffect(() => {
    if (!state.open) return;
    setError(null);
    setConfirmOpen(false);
    setIsDeleting(false);
    setDeleteError(null);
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
      setColorId(null);
      setPropagateColor(true);
      // 繰り返しは毎回リセット
      setRecFreq("NONE");
      setRecByDay([]);
      setRecEndKind("none");
      setRecCount("10");
      // until のデフォルトはイベント日の 3 か月後あたり (任意)
      setRecUntilYmd(shiftYmd(state.date, 90));
    } else {
      const e = state.event;
      setSummary(e.summary);
      setDescription(e.description ?? "");
      setStartHm(utcIsoToJstHm(e.startIso));
      setEndHm(utcIsoToJstHm(e.endIso));
      setCalendarId(e.calendarId);
      setColorId(e.colorId ?? null);
      // テンプレ由来の予定なら既定で「同テンプレに反映」 ON
      setPropagateColor(!!e.tplId);
    }
  }, [state]);

  if (!state.open) return null;

  const { date, calendars } = state;

  const submit = () => {
    setError(null);
    startTransition(async () => {
      // 新規モードのみ繰り返しを組み立て
      let recurrence: RecurrenceInput | undefined;
      if (state.mode === "new" && recFreq !== "NONE") {
        const end: RecurrenceInput["end"] =
          recEndKind === "count"
            ? { kind: "count", count: Number(recCount) }
            : recEndKind === "until"
              ? { kind: "until", untilYmd: recUntilYmd }
              : { kind: "none" };
        recurrence = {
          freq: recFreq,
          byDay: recFreq === "WEEKLY" ? recByDay : undefined,
          end,
        };
      }

      const input = {
        calendarId,
        summary,
        description,
        date,
        startHm,
        endHm,
        recurrence,
        colorId,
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
      // 編集モードで「同テンプレ由来にも反映」ON かつ色が変更された場合、横断 patch
      if (
        state.mode === "edit" &&
        propagateColor &&
        state.event.tplId &&
        (state.event.colorId ?? null) !== colorId
      ) {
        const pres = await propagateColorByTplIdAction(
          state.event.tplId,
          colorId,
        );
        if (!pres.ok) {
          setError(pres.error);
          if (pres.needReauth) setTimeout(() => router.push("/"), 1200);
          return;
        }
      }
      if (typeof window !== "undefined") {
        localStorage.setItem(LS_LAST_CAL, calendarId);
      }
      dayDialog.close();
      router.refresh();
    });
  };

  // 削除実行 (編集モードのみ)
  const handleDelete = () => {
    if (state.mode !== "edit") return;
    const { calendarId: targetCalendarId, id: targetEventId } = state.event;
    setDeleteError(null);
    setIsDeleting(true);
    startTransition(async () => {
      const res = await deleteEventAction(targetCalendarId, targetEventId);
      if (!res.ok) {
        setIsDeleting(false);
        if (res.needReauth) {
          router.push("/");
          return;
        }
        setDeleteError(res.error);
        return;
      }
      // 成功: 両ダイアログを閉じてリフレッシュ
      setIsDeleting(false);
      setConfirmOpen(false);
      dayDialog.close();
      router.refresh();
    });
  };

  return (
    <>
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
              <Label htmlFor="ev-start">開始</Label>
              <Input
                id="ev-start"
                type="time"
                value={startHm}
                onChange={(e) => setStartHm(e.target.value)}
                step={60}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ev-end">終了</Label>
              <Input
                id="ev-end"
                type="time"
                value={endHm}
                onChange={(e) => setEndHm(e.target.value)}
                step={60}
              />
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
            <Label>色</Label>
            <ColorPicker
              value={colorId}
              onChange={setColorId}
              calendarColor={
                calendars.find((c) => c.id === calendarId)?.backgroundColor
              }
            />
            {state.mode === "edit" && state.event.tplId && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={propagateColor}
                  onChange={(e) => setPropagateColor(e.target.checked)}
                />
                同じテンプレ由来の予定にも色を反映する
              </label>
            )}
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

          {state.mode === "new" && (
            <RecurrenceFields
              freq={recFreq}
              onFreqChange={setRecFreq}
              byDay={recByDay}
              onByDayChange={setRecByDay}
              endKind={recEndKind}
              onEndKindChange={setRecEndKind}
              count={recCount}
              onCountChange={setRecCount}
              untilYmd={recUntilYmd}
              onUntilYmdChange={setRecUntilYmd}
            />
          )}

          {error && (
            <div className="text-sm text-destructive">{error}</div>
          )}
        </div>

        <DialogFooter className={state.mode === "edit" ? "sm:justify-between" : undefined}>
          {state.mode === "edit" ? (
            <Button
              variant="destructive"
              onClick={() => {
                setDeleteError(null);
                setConfirmOpen(true);
              }}
              disabled={pending || isDeleting}
            >
              削除
            </Button>
          ) : null}
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => dayDialog.close()}
              disabled={pending || isDeleting}
            >
              キャンセル
            </Button>
            <Button
              onClick={submit}
              disabled={pending || isDeleting || !summary.trim() || !calendarId}
            >
              {pending && !isDeleting ? "保存中..." : "保存"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* 削除確認ダイアログ (Dialog の二段重ね — 親 Dialog と並列) */}
    <Dialog
      open={confirmOpen}
      onOpenChange={(o) => {
        if (isDeleting) return; // 削除中は閉じさせない
        setConfirmOpen(o);
        if (!o) setDeleteError(null);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>予定を削除しますか?</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          この操作は取り消せません。繰り返しイベントの場合は全インスタンスが削除されます。
        </p>
        {deleteError && (
          <div className="text-sm text-destructive">{deleteError}</div>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setConfirmOpen(false)}
            disabled={isDeleting}
          >
            キャンセル
          </Button>
          <Button
            variant="destructive"
            onClick={handleDelete}
            disabled={isDeleting}
          >
            {isDeleting ? "削除中..." : "削除する"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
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

function ColorPicker({
  value,
  onChange,
  calendarColor,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  calendarColor: string | undefined;
}) {
  const defaultBg = calendarColor ?? "#4f46e5";
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => onChange(null)}
        title="カレンダー既定"
        aria-label="カレンダー既定色"
        aria-pressed={value === null}
        className={cn(
          "h-7 w-7 rounded-full border-2 flex items-center justify-center transition-colors",
          value === null ? "border-foreground" : "border-transparent hover:border-muted-foreground",
        )}
      >
        <span
          className="h-5 w-5 rounded-full"
          style={{ backgroundColor: defaultBg }}
        />
      </button>
      {EVENT_COLORS.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => onChange(c.id)}
          title={c.label}
          aria-label={c.label}
          aria-pressed={value === c.id}
          className={cn(
            "h-7 w-7 rounded-full border-2 transition-colors",
            value === c.id ? "border-foreground" : "border-transparent hover:border-muted-foreground",
          )}
          style={{ backgroundColor: c.background }}
        />
      ))}
    </div>
  );
}

// --- 繰り返し (新規モードのみ) ---

type RecurrenceFreqOrNone = "NONE" | RecurrenceFreq;

const FREQ_LABEL: Record<RecurrenceFreqOrNone, string> = {
  NONE: "繰り返さない",
  DAILY: "毎日",
  WEEKLY: "毎週",
  MONTHLY: "毎月",
  YEARLY: "毎年",
};

const BYDAY_LABEL: { value: RecurrenceByDay; label: string }[] = [
  { value: "MO", label: "月" },
  { value: "TU", label: "火" },
  { value: "WE", label: "水" },
  { value: "TH", label: "木" },
  { value: "FR", label: "金" },
  { value: "SA", label: "土" },
  { value: "SU", label: "日" },
];

function RecurrenceFields({
  freq,
  onFreqChange,
  byDay,
  onByDayChange,
  endKind,
  onEndKindChange,
  count,
  onCountChange,
  untilYmd,
  onUntilYmdChange,
}: {
  freq: RecurrenceFreqOrNone;
  onFreqChange: (v: RecurrenceFreqOrNone) => void;
  byDay: RecurrenceByDay[];
  onByDayChange: (v: RecurrenceByDay[]) => void;
  endKind: "none" | "count" | "until";
  onEndKindChange: (v: "none" | "count" | "until") => void;
  count: string;
  onCountChange: (v: string) => void;
  untilYmd: string;
  onUntilYmdChange: (v: string) => void;
}) {
  const toggleByDay = (d: RecurrenceByDay) => {
    if (byDay.includes(d)) {
      onByDayChange(byDay.filter((x) => x !== d));
    } else {
      onByDayChange([...byDay, d]);
    }
  };

  return (
    <div className="grid gap-2 rounded-md border p-3">
      <div className="grid gap-1.5">
        <Label>繰り返し</Label>
        <Select
          value={freq}
          onValueChange={(v) => onFreqChange(v as RecurrenceFreqOrNone)}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(FREQ_LABEL) as RecurrenceFreqOrNone[]).map((k) => (
              <SelectItem key={k} value={k}>
                {FREQ_LABEL[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {freq === "WEEKLY" && (
        <div className="grid gap-1.5">
          <Label>曜日</Label>
          <div className="flex flex-wrap gap-1">
            {BYDAY_LABEL.map((d) => {
              const active = byDay.includes(d.value);
              return (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => toggleByDay(d.value)}
                  className={
                    "h-8 w-8 rounded-md border text-sm " +
                    (active
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background hover:bg-accent")
                  }
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {freq !== "NONE" && (
        <div className="grid gap-1.5">
          <Label>終了条件</Label>
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="rec-end"
                checked={endKind === "none"}
                onChange={() => onEndKindChange("none")}
              />
              なし (無期限)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="rec-end"
                checked={endKind === "count"}
                onChange={() => onEndKindChange("count")}
              />
              回数:
              <Input
                type="number"
                min={1}
                max={999}
                value={count}
                onChange={(e) => onCountChange(e.target.value)}
                onFocus={() => onEndKindChange("count")}
                className="w-20"
              />
              回
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="rec-end"
                checked={endKind === "until"}
                onChange={() => onEndKindChange("until")}
              />
              日付まで:
              <Input
                type="date"
                value={untilYmd}
                onChange={(e) => onUntilYmdChange(e.target.value)}
                onFocus={() => onEndKindChange("until")}
                className="w-40"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
