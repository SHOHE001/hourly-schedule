import { redirect } from "next/navigation";
import { auth } from "@/auth";
import {
  fetchCalendarList,
  fetchEventsForDay,
  GcalUnauthorizedError,
} from "@/lib/gcal";
import { todayJst } from "@/lib/date";
import type { CalendarEvent, CalendarSummary } from "@/lib/types";
import { DayHeader } from "@/components/DayHeader";
import { DayView } from "@/components/DayView";
import { signOutAction } from "@/app/day/actions";
import { Button } from "@/components/ui/button";

type SearchParams = Promise<{ date?: string }>;

export default async function DayPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const session = await auth();
  if (!session?.accessToken || session.error === "RefreshAccessTokenError") {
    redirect("/");
  }

  const sp = await searchParams;
  const dateParam = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : todayJst();

  let calendars: CalendarSummary[] = [];
  let events: CalendarEvent[] = [];
  let failures: { calendarId: string; calendarSummary?: string; message: string }[] = [];
  let fatal: string | null = null;

  try {
    calendars = await fetchCalendarList(session.accessToken);
    const result = await fetchEventsForDay(session.accessToken, dateParam);
    events = result.events;
    failures = result.failures;
  } catch (e) {
    if (e instanceof GcalUnauthorizedError) {
      redirect("/");
    }
    fatal = (e as Error).message;
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="max-w-4xl mx-auto px-4 py-6 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">schedule</h1>
          <form action={signOutAction}>
            <Button type="submit" variant="ghost" size="sm">
              サインアウト
            </Button>
          </form>
        </div>

        <DayHeader date={dateParam} calendars={calendars} />

        {fatal && (
          <div className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            データ取得に失敗しました: {fatal}
          </div>
        )}

        {failures.length > 0 && (
          <div className="rounded-md border border-yellow-400/40 bg-yellow-50 px-3 py-2 text-sm text-yellow-900">
            一部カレンダーの読み込みに失敗しました:{" "}
            {failures.map((f) => f.calendarSummary ?? f.calendarId).join(", ")}
          </div>
        )}

        <DayView date={dateParam} events={events} calendars={calendars} />
      </div>
    </main>
  );
}
