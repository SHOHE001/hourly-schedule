"use client";

import type { CalendarEvent, CalendarSummary } from "@/lib/types";
import { DayGrid } from "@/components/DayGrid";
import { EventDialog } from "@/components/EventDialog";

export function DayView({
  date,
  events,
  calendars,
}: {
  date: string;
  events: CalendarEvent[];
  calendars: CalendarSummary[];
}) {
  const allDay = events.filter((e) => e.allDay);
  const timed = events.filter((e) => !e.allDay);

  return (
    <>
      <DayGrid
        date={date}
        events={timed}
        allDayEvents={allDay}
        calendars={calendars}
      />
      <EventDialog />
    </>
  );
}
