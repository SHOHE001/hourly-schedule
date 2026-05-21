"use client";

// 開いている日の予定を「1日テンプレ」としてスナップショット保存するダイアログ。
// - 名前を入力 → localStorage の templates store に DayTemplate として追加
// - 終日イベントと、JST 同一日に収まらない予定 (跨日 / 0 分) はスキップ
// - 作成済みの予定の colorId / calendarId をそのまま引き継ぐ

import { useEffect, useMemo, useState } from "react";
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
  templateDialog,
  useTemplateDialog,
} from "@/components/templateDialogStore";
import {
  addDayTemplate,
  loadTemplates,
  saveTemplates,
  type DayTemplateItem,
} from "@/lib/templates";
import { utcIsoToJstHm } from "@/lib/date";
import { EVENT_COLORS } from "@/lib/eventColors";
import type { CalendarEvent } from "@/lib/types";

type Candidate = {
  e: CalendarEvent;
  startHm: string;
  endHm: string;
  ok: boolean; // false = スキップ対象 (跨日 / 0 分 / allDay)
};

function buildCandidates(events: CalendarEvent[]): Candidate[] {
  return events.map((e) => {
    if (e.allDay) return { e, startHm: "", endHm: "", ok: false };
    const startHm = utcIsoToJstHm(e.startIso);
    const endHm = utcIsoToJstHm(e.endIso);
    // 跨日 / 0 分は対象外
    const ok = endHm > startHm;
    return { e, startHm, endHm, ok };
  });
}

export function DaySnapshotDialog() {
  const state = useTemplateDialog();
  const isOpen = state.open && state.mode === "snapshot";

  const events = isOpen ? state.events : [];
  const date = isOpen ? state.date : "";

  const [name, setName] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const candidates = useMemo(() => buildCandidates(events), [events]);

  useEffect(() => {
    if (isOpen) {
      setName(`${date} のテンプレ`);
      // 既定で全候補 (ok のみ) を選択
      setSelected(
        new Set(candidates.filter((c) => c.ok).map((c) => c.e.id)),
      );
      setError(null);
      setDone(null);
    }
  }, [isOpen, date, candidates]);

  if (!isOpen) return null;

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const submit = () => {
    setError(null);
    if (!name.trim()) {
      setError("テンプレ名を入力してください");
      return;
    }
    const picked = candidates.filter((c) => c.ok && selected.has(c.e.id));
    if (picked.length === 0) {
      setError("1 件以上選択してください");
      return;
    }
    const items: Omit<DayTemplateItem, "id">[] = picked.map((c) => ({
      summary: c.e.summary,
      description: c.e.description,
      startHm: c.startHm,
      endHm: c.endHm,
      calendarId: c.e.calendarId,
      colorId: c.e.colorId,
    }));
    const store = loadTemplates();
    const next = addDayTemplate(store, { name: name.trim(), items });
    saveTemplates(next);
    setDone(`「${name.trim()}」を保存しました (${items.length} 件)`);
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) templateDialog.close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>この日を 1 日テンプレとして保存</DialogTitle>
        </DialogHeader>

        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="snap-name">テンプレ名</Label>
            <Input
              id="snap-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </div>

          <div className="grid gap-1.5">
            <Label>含める予定</Label>
            <div className="grid gap-1 rounded-md border p-2 max-h-72 overflow-y-auto">
              {candidates.length === 0 && (
                <p className="text-xs text-muted-foreground">予定がありません</p>
              )}
              {candidates.map((c) => {
                const colorBg = c.e.colorId
                  ? EVENT_COLORS.find((x) => x.id === c.e.colorId)?.background
                  : c.e.calendarColor ?? undefined;
                return (
                  <label
                    key={c.e.id}
                    className={
                      "flex items-center gap-2 text-sm rounded px-1 py-0.5 " +
                      (c.ok ? "hover:bg-accent/40" : "opacity-50")
                    }
                  >
                    <input
                      type="checkbox"
                      checked={c.ok && selected.has(c.e.id)}
                      onChange={() => c.ok && toggle(c.e.id)}
                      disabled={!c.ok}
                    />
                    {colorBg && (
                      <span
                        className="inline-block h-3 w-3 rounded-sm shrink-0"
                        style={{ backgroundColor: colorBg }}
                        aria-hidden
                      />
                    )}
                    <span className="tabular-nums text-xs text-muted-foreground w-24 shrink-0">
                      {c.ok ? `${c.startHm}–${c.endHm}` : c.e.allDay ? "終日" : "跨日/不正"}
                    </span>
                    <span className="truncate">{c.e.summary}</span>
                  </label>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">
              終日 / 日付をまたぐ予定は対象外です。
            </p>
          </div>

          {error && <div className="text-sm text-destructive">{error}</div>}
          {done && <div className="text-sm text-emerald-600">{done}</div>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => templateDialog.close()}>
            {done ? "閉じる" : "キャンセル"}
          </Button>
          <Button onClick={submit} disabled={!!done}>
            保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
