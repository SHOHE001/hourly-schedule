"use client";

import type { CalendarEvent } from "@/lib/types";
import { utcIsoToJstHm, utcIsoToJstMinutesOfDay } from "@/lib/date";
import { eventDisplayColor } from "@/lib/eventColors";
import { cn } from "@/lib/utils";

const ROW_PX = 48; // 1 hour
const PX_PER_MIN = ROW_PX / 60;

export function EventBlock({
  event,
  date,
  onClick,
}: {
  event: CalendarEvent;
  date: string;
  onClick: () => void;
}) {
  // 当日にクリップ
  const startMin = Math.max(0, utcIsoToJstMinutesOfDay(event.startIso, date));
  const endMin = Math.min(24 * 60, utcIsoToJstMinutesOfDay(event.endIso, date));
  const top = startMin * PX_PER_MIN;
  const height = Math.max(20, (endMin - startMin) * PX_PER_MIN);

  const bg = eventDisplayColor(event.colorId, event.calendarColor);

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "absolute left-1 right-1 rounded-md px-2 py-1 text-left text-xs text-white shadow-sm overflow-hidden",
        "hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-ring",
      )}
      style={{ top, height, backgroundColor: bg }}
      title={`${event.summary} (${utcIsoToJstHm(event.startIso)}-${utcIsoToJstHm(event.endIso)})`}
    >
      <div className="font-medium truncate">{event.summary}</div>
      <div className="opacity-90 tabular-nums">
        {utcIsoToJstHm(event.startIso)}-{utcIsoToJstHm(event.endIso)}
      </div>
    </button>
  );
}
