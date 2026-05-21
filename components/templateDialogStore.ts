"use client";

// テンプレ管理 / 適用ダイアログの開閉を共有する自前 store。
// dayDialogStore.ts と同じ作り (useSyncExternalStore + module-level state)。

import { useSyncExternalStore } from "react";
import type { CalendarEvent, CalendarSummary } from "@/lib/types";

export type TemplateDialogState =
  | { open: false }
  | {
      open: true;
      mode: "apply" | "manage";
      /** 適用 UI で初期表示する日付 (YYYY-MM-DD JST) */
      date: string;
      calendars: CalendarSummary[];
    }
  | {
      open: true;
      mode: "snapshot";
      /** スナップショット対象の日付 (YYYY-MM-DD JST) */
      date: string;
      calendars: CalendarSummary[];
      /** スナップショット対象の予定 (allDay 含む。表示時にフィルタする) */
      events: CalendarEvent[];
    };

let state: TemplateDialogState = { open: false };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export const templateDialog = {
  openApply(p: { date: string; calendars: CalendarSummary[] }) {
    state = { open: true, mode: "apply", date: p.date, calendars: p.calendars };
    emit();
  },
  openManage(p: { date: string; calendars: CalendarSummary[] }) {
    state = { open: true, mode: "manage", date: p.date, calendars: p.calendars };
    emit();
  },
  openSnapshot(p: {
    date: string;
    calendars: CalendarSummary[];
    events: CalendarEvent[];
  }) {
    state = {
      open: true,
      mode: "snapshot",
      date: p.date,
      calendars: p.calendars,
      events: p.events,
    };
    emit();
  },
  close() {
    state = { open: false };
    emit();
  },
};

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
function getSnapshot() {
  return state;
}

export function useTemplateDialog(): TemplateDialogState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
