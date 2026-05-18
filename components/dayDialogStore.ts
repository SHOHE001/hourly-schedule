"use client";

// シンプルな client-side store
// new / edit ダイアログの開閉を DayHeader / DayGrid / DayView 間で共有する。

import { useSyncExternalStore } from "react";
import type { CalendarEvent, CalendarSummary } from "@/lib/types";

export type DialogModeNew = {
  mode: "new";
  date: string;
  startHm: string;
  endHm: string;
  calendars: CalendarSummary[];
};

export type DialogModeEdit = {
  mode: "edit";
  event: CalendarEvent;
  date: string;
  calendars: CalendarSummary[];
};

export type DialogState =
  | { open: false }
  | ({ open: true } & (DialogModeNew | DialogModeEdit));

let state: DialogState = { open: false };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export const dayDialog = {
  openNew(p: Omit<DialogModeNew, "mode">) {
    state = { open: true, mode: "new", ...p };
    emit();
  },
  openEdit(p: Omit<DialogModeEdit, "mode">) {
    state = { open: true, mode: "edit", ...p };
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

export function useDayDialogState(): DialogState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
