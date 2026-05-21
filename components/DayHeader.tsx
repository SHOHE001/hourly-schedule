"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  LayoutTemplate,
  List,
  PieChart,
  Plus,
  Settings,
} from "lucide-react";
import { formatYmdWithWeekday, shiftYmd, todayJst } from "@/lib/date";
import type { CalendarEvent, CalendarSummary } from "@/lib/types";
import { dayDialog } from "@/components/dayDialogStore";
import { templateDialog } from "@/components/templateDialogStore";

export type DayViewMode = "list" | "clock";

export function DayHeader({
  date,
  calendars,
  events,
  view,
  onViewChange,
}: {
  date: string;
  calendars: CalendarSummary[];
  /** 「この日をテンプレ化」用。未指定なら空配列扱い */
  events?: CalendarEvent[];
  view?: DayViewMode;
  onViewChange?: (v: DayViewMode) => void;
}) {
  const router = useRouter();
  const prev = shiftYmd(date, -1);
  const next = shiftYmd(date, 1);
  const today = todayJst();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="icon" asChild>
        <Link href={`/day?date=${prev}`} aria-label="前日">
          <ChevronLeft className="h-4 w-4" />
        </Link>
      </Button>
      <Button variant="outline" size="icon" asChild>
        <Link href={`/day?date=${next}`} aria-label="翌日">
          <ChevronRight className="h-4 w-4" />
        </Link>
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() => router.push(`/day?date=${today}`)}
        disabled={date === today}
      >
        今日
      </Button>
      <div className="px-2 text-lg font-medium tabular-nums">
        {formatYmdWithWeekday(date)} <span className="text-xs text-muted-foreground">JST</span>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {view && onViewChange && (
          <div
            role="group"
            aria-label="ビュー切替"
            className="inline-flex overflow-hidden rounded-md border"
          >
            <Button
              type="button"
              variant={view === "list" ? "default" : "ghost"}
              size="sm"
              className="rounded-none"
              aria-pressed={view === "list"}
              aria-label="縦型ビュー"
              title="縦型ビュー"
              onClick={() => onViewChange("list")}
            >
              <List className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant={view === "clock" ? "default" : "ghost"}
              size="sm"
              className="rounded-none"
              aria-pressed={view === "clock"}
              aria-label="円型ビュー"
              title="円型ビュー"
              onClick={() => onViewChange("clock")}
            >
              <PieChart className="h-4 w-4" />
            </Button>
          </div>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() => templateDialog.openApply({ date, calendars })}
        >
          <LayoutTemplate className="h-4 w-4" />
          テンプレ適用
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!events || events.length === 0}
          onClick={() =>
            templateDialog.openSnapshot({
              date,
              calendars,
              events: events ?? [],
            })
          }
          title="この日をテンプレ化"
        >
          <Camera className="h-4 w-4" />
          この日をテンプレ化
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => templateDialog.openManage({ date, calendars })}
        >
          <Settings className="h-4 w-4" />
          テンプレ管理
        </Button>
        <Button
          size="sm"
          onClick={() =>
            dayDialog.openNew({
              date,
              startHm: "09:00",
              endHm: "10:00",
              calendars,
            })
          }
        >
          <Plus className="h-4 w-4" />
          予定を追加
        </Button>
      </div>
    </div>
  );
}
