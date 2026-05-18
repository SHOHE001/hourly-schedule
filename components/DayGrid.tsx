"use client";

import type { CalendarEvent, CalendarSummary } from "@/lib/types";
import { EventBlock } from "@/components/EventBlock";
import { dayDialog } from "@/components/dayDialogStore";

const HOUR_PX = 48;
const TOTAL_HEIGHT = HOUR_PX * 24; // 1152

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function addMinutesToHm(hm: string, deltaMin: number): string {
  const [h, m] = hm.split(":").map(Number);
  const total = (h * 60 + m + deltaMin + 24 * 60) % (24 * 60);
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

export function DayGrid({
  date,
  events,
  calendars,
  allDayEvents,
}: {
  date: string;
  events: CalendarEvent[];
  calendars: CalendarSummary[];
  allDayEvents: CalendarEvent[];
}) {
  const handleHourClick = (hour: number) => {
    const startHm = `${pad2(hour)}:00`;
    dayDialog.openNew({
      date,
      startHm,
      endHm: addMinutesToHm(startHm, 60),
      calendars,
    });
  };

  return (
    <div className="rounded-lg border bg-card">
      {allDayEvents.length > 0 && (
        <div className="border-b px-3 py-2 space-y-1">
          <div className="text-xs text-muted-foreground">終日</div>
          <div className="flex flex-wrap gap-1">
            {allDayEvents.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() =>
                  dayDialog.openEdit({ event: e, date, calendars })
                }
                className="rounded px-2 py-0.5 text-xs text-white"
                style={{ backgroundColor: e.calendarColor ?? "#4f46e5" }}
              >
                {e.summary}
              </button>
            ))}
          </div>
        </div>
      )}

      <div
        className="relative grid"
        style={{ gridTemplateColumns: "56px 1fr", height: TOTAL_HEIGHT }}
      >
        {/* 時刻ラベル列 */}
        <div className="border-r">
          {Array.from({ length: 24 }, (_, h) => (
            <div
              key={h}
              className="border-b text-[11px] text-muted-foreground tabular-nums px-2 pt-1"
              style={{ height: HOUR_PX }}
            >
              {pad2(h)}:00
            </div>
          ))}
        </div>

        {/* イベント列 */}
        <div className="relative">
          {/* 背景: 1 時間ごとの空きセル */}
          {Array.from({ length: 24 }, (_, h) => (
            <button
              key={h}
              type="button"
              aria-label={`${pad2(h)}:00 の枠に予定を追加`}
              onClick={() => handleHourClick(h)}
              className="block w-full border-b hover:bg-accent/40 text-left"
              style={{ height: HOUR_PX }}
            />
          ))}
          {/* イベント絶対配置 */}
          {events.map((e) => (
            <EventBlock
              key={`${e.calendarId}:${e.id}`}
              event={e}
              date={date}
              onClick={() => dayDialog.openEdit({ event: e, date, calendars })}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
