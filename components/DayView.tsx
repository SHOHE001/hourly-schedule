"use client";

import { useCallback, useEffect, useState } from "react";
import type { CalendarEvent, CalendarSummary } from "@/lib/types";
import { DayGrid } from "@/components/DayGrid";
import { DayClock } from "@/components/DayClock";
import { DayHeader, type DayViewMode } from "@/components/DayHeader";
import { EventDialog } from "@/components/EventDialog";
import { TemplateApplyDialog } from "@/components/TemplateApplyDialog";
import { TemplateManagerDialog } from "@/components/TemplateManagerDialog";
import { DaySnapshotDialog } from "@/components/DaySnapshotDialog";

const STORAGE_KEY = "schedule:dayView:v1";

export type DayLoadFailure = {
  calendarId: string;
  calendarSummary?: string;
  message: string;
};

export function DayView({
  date,
  events,
  calendars,
  fatal,
  failures,
}: {
  date: string;
  events: CalendarEvent[];
  calendars: CalendarSummary[];
  fatal?: string | null;
  failures?: DayLoadFailure[];
}) {
  const allDay = events.filter((e) => e.allDay);
  const timed = events.filter((e) => !e.allDay);

  // SSR との初期 mismatch を避けるため、初期値は "list" 固定にしておき
  // mount 後に localStorage から復元する。
  const [view, setView] = useState<DayViewMode>("list");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "list" || saved === "clock") {
        setView(saved);
      }
    } catch {
      // localStorage 利用不可 (プライベートモード等) は無視
    }
  }, []);

  const handleViewChange = useCallback((v: DayViewMode) => {
    setView(v);
    try {
      window.localStorage.setItem(STORAGE_KEY, v);
    } catch {
      // 無視
    }
  }, []);

  return (
    <div className="space-y-4">
      <DayHeader
        date={date}
        calendars={calendars}
        events={events}
        view={view}
        onViewChange={handleViewChange}
      />

      {fatal && (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          データ取得に失敗しました: {fatal}
        </div>
      )}

      {failures && failures.length > 0 && (
        <div className="rounded-md border border-yellow-400/40 bg-yellow-50 px-3 py-2 text-sm text-yellow-900">
          一部カレンダーの読み込みに失敗しました:{" "}
          {failures.map((f) => f.calendarSummary ?? f.calendarId).join(", ")}
        </div>
      )}

      {view === "list" ? (
        <DayGrid
          date={date}
          events={timed}
          allDayEvents={allDay}
          calendars={calendars}
        />
      ) : (
        <DayClock date={date} events={events} calendars={calendars} />
      )}
      <EventDialog />
      <TemplateApplyDialog />
      <TemplateManagerDialog />
      <DaySnapshotDialog />
    </div>
  );
}
