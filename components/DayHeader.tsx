"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { formatYmdWithWeekday, shiftYmd, todayJst } from "@/lib/date";
import type { CalendarSummary } from "@/lib/types";
import { dayDialog } from "@/components/dayDialogStore";

export function DayHeader({
  date,
  calendars,
}: {
  date: string;
  calendars: CalendarSummary[];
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
      <div className="ml-auto">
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
