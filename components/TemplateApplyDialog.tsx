"use client";

// テンプレ適用 UI:
// - 個別 or セット を選択
// - 日付範囲 from / to を指定 (既定は両方とも開いた日)
// - 適用ボタンで EventFormInput[] を生成し createEventAction を順次実行
// - 進捗 (done/total + エラー一覧) を表示
// - needReauth で即中断 → "/" へリダイレクト
// - 完了後 router.refresh()

import { useEffect, useMemo, useRef, useState } from "react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  templateDialog,
  useTemplateDialog,
} from "@/components/templateDialogStore";
import {
  enumerateJstDates,
  expandDayTemplate,
  expandSet,
  expandTemplateToDates,
  loadTemplates,
  type TemplateStore,
} from "@/lib/templates";
import { createEventAction } from "@/app/day/actions";
import type { CalendarSummary, EventFormInput } from "@/lib/types";

type Progress = {
  done: number;
  total: number;
  errors: { label: string; message: string }[];
};

export function TemplateApplyDialog() {
  const state = useTemplateDialog();
  const router = useRouter();

  const [store, setStore] = useState<TemplateStore>({
    version: 1,
    items: [],
    sets: [],
    days: [],
  });
  const [target, setTarget] = useState<string>("");
  const [fromYmd, setFromYmd] = useState<string>("");
  const [toYmd, setToYmd] = useState<string>("");
  const [progress, setProgress] = useState<Progress | null>(null);
  const [running, setRunning] = useState(false);
  const cancelledRef = useRef(false);

  // 早期 return より「前」にすべてのフックを呼ぶ (Rules of Hooks)
  const isApplyOpen = state.open && state.mode === "apply";
  const openDate = isApplyOpen ? state.date : "";
  const calendars: CalendarSummary[] = isApplyOpen ? state.calendars : [];

  // open するたびに再読み込み + フォーム初期化
  useEffect(() => {
    if (isApplyOpen) {
      setStore(loadTemplates());
      setTarget("");
      setFromYmd(openDate);
      setToYmd(openDate);
      setProgress(null);
      setRunning(false);
      cancelledRef.current = false;
    }
  }, [isApplyOpen, openDate]);

  // primary フォールバック (個別テンプレで calendarId 未指定のとき使う)
  const fallbackCalendarId =
    calendars.find((c) => c.primary)?.id ?? calendars[0]?.id ?? "";

  const dates = enumerateJstDates(fromYmd, toYmd);

  // target = "item:<id>" or "set:<id>"
  const buildInputs = (): { inputs: EventFormInput[]; label: string } => {
    if (!target) return { inputs: [], label: "" };
    const [kind, id] = target.split(":");
    if (kind === "item") {
      const item = store.items.find((i) => i.id === id);
      if (!item) return { inputs: [], label: "" };
      return {
        inputs: expandTemplateToDates(item, dates, fallbackCalendarId),
        label: item.name,
      };
    }
    if (kind === "set") {
      const set = store.sets.find((s) => s.id === id);
      if (!set) return { inputs: [], label: "" };
      return {
        inputs: expandSet(set, store.items, dates, fallbackCalendarId),
        label: set.name,
      };
    }
    if (kind === "day") {
      const day = store.days.find((d) => d.id === id);
      if (!day) return { inputs: [], label: "" };
      return {
        inputs: expandDayTemplate(day, dates, fallbackCalendarId),
        label: day.name,
      };
    }
    return { inputs: [], label: "" };
  };

  const preview = useMemo(buildInputs, [target, store, fromYmd, toYmd, fallbackCalendarId]);

  if (!isApplyOpen) return null;

  const canApply =
    !running &&
    !!target &&
    dates.length > 0 &&
    preview.inputs.length > 0 &&
    !!fallbackCalendarId;

  const apply = async () => {
    const { inputs } = buildInputs();
    if (inputs.length === 0) return;

    setRunning(true);
    cancelledRef.current = false;
    setProgress({ done: 0, total: inputs.length, errors: [] });

    for (let i = 0; i < inputs.length; i++) {
      if (cancelledRef.current) break;
      const input = inputs[i];
      const label = `${input.date} ${input.startHm} ${input.summary}`;
      try {
        const res = await createEventAction(input);
        if (!res.ok) {
          if (res.needReauth) {
            // 認証切れ: 即中断して再ログインへ
            setProgress((p) =>
              p
                ? {
                    ...p,
                    done: i,
                    errors: [
                      ...p.errors,
                      { label, message: "認証切れ。再ログインしてください" },
                    ],
                  }
                : p,
            );
            setRunning(false);
            setTimeout(() => router.push("/"), 1200);
            return;
          }
          setProgress((p) =>
            p
              ? {
                  ...p,
                  done: i + 1,
                  errors: [...p.errors, { label, message: res.error }],
                }
              : p,
          );
        } else {
          setProgress((p) => (p ? { ...p, done: i + 1 } : p));
        }
      } catch (e) {
        const message = (e as Error).message || String(e);
        setProgress((p) =>
          p
            ? {
                ...p,
                done: i + 1,
                errors: [...p.errors, { label, message }],
              }
            : p,
        );
      }
    }

    setRunning(false);
    router.refresh();
  };

  const close = () => {
    if (running) {
      cancelledRef.current = true;
    }
    templateDialog.close();
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>テンプレートを適用</DialogTitle>
        </DialogHeader>

        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>テンプレ / セット</Label>
            <Select value={target} onValueChange={setTarget}>
              <SelectTrigger>
                <SelectValue placeholder="適用するテンプレを選択" />
              </SelectTrigger>
              <SelectContent>
                {store.items.length === 0 &&
                  store.sets.length === 0 &&
                  store.days.length === 0 && (
                    <SelectItem value="__empty__" disabled>
                      テンプレがありません (管理から追加してください)
                    </SelectItem>
                  )}
                {store.days.length > 0 && (
                  <SelectGroupLabel>1日テンプレ</SelectGroupLabel>
                )}
                {store.days.map((d) => (
                  <SelectItem key={`day:${d.id}`} value={`day:${d.id}`}>
                    {d.name}{" "}
                    <span className="text-xs text-muted-foreground">
                      ({d.items.length} 件)
                    </span>
                  </SelectItem>
                ))}
                {store.items.length > 0 && (
                  <SelectGroupLabel>個別テンプレ</SelectGroupLabel>
                )}
                {store.items.map((it) => (
                  <SelectItem key={`item:${it.id}`} value={`item:${it.id}`}>
                    {it.name}{" "}
                    <span className="text-xs text-muted-foreground">
                      {it.startHm}–{it.endHm}
                      {it.recurrence ? " (繰り返し)" : ""}
                    </span>
                  </SelectItem>
                ))}
                {store.sets.length > 0 && (
                  <SelectGroupLabel>セット</SelectGroupLabel>
                )}
                {store.sets.map((s) => (
                  <SelectItem key={`set:${s.id}`} value={`set:${s.id}`}>
                    {s.name}{" "}
                    <span className="text-xs text-muted-foreground">
                      ({s.itemIds.length} 件)
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="apply-from">開始日</Label>
              <Input
                id="apply-from"
                type="date"
                value={fromYmd}
                onChange={(e) => setFromYmd(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="apply-to">終了日</Label>
              <Input
                id="apply-to"
                type="date"
                value={toYmd}
                onChange={(e) => setToYmd(e.target.value)}
              />
            </div>
          </div>

          <div className="rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            {dates.length === 0
              ? "日付範囲が無効です"
              : preview.inputs.length === 0
                ? target
                  ? "適用対象が空です"
                  : "テンプレを選択してください"
                : `${dates.length} 日 × ${preview.label} → ${preview.inputs.length} 件投入`}
            {!fallbackCalendarId && (
              <div className="text-destructive">
                書き込み可能なカレンダーが見つかりません
              </div>
            )}
          </div>

          {progress && (
            <div className="grid gap-1 rounded-md border px-3 py-2 text-sm">
              <div>
                進捗: {progress.done} / {progress.total}
                {running ? " (実行中...)" : " (完了)"}
              </div>
              {progress.errors.length > 0 && (
                <div className="grid gap-0.5 text-xs text-destructive max-h-32 overflow-y-auto">
                  {progress.errors.map((e, idx) => (
                    <div key={idx}>
                      ✗ {e.label}: {e.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={running}>
            {running ? "中断して閉じる" : "閉じる"}
          </Button>
          <Button onClick={apply} disabled={!canApply}>
            {running ? "適用中..." : "適用"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// shadcn の Select は SelectGroup/SelectLabel を分離するが、ここでは軽量に擬似ラベルだけ。
function SelectGroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </div>
  );
}
