"use server";

import { auth, signOut } from "@/auth";
import {
  createEvent as gcalCreateEvent,
  moveEvent as gcalMoveEvent,
  patchEvent as gcalPatchEvent,
  GcalUnauthorizedError,
} from "@/lib/gcal";
import { jstHmToUtcIso } from "@/lib/date";
import type { EventFormInput } from "@/lib/types";
import { revalidatePath } from "next/cache";

export type ActionResult =
  | { ok: true }
  | { ok: false; error: string; needReauth?: boolean };

async function requireAccessToken(): Promise<
  { ok: true; token: string } | { ok: false; result: ActionResult }
> {
  const session = await auth();
  if (!session?.accessToken || session.error === "RefreshAccessTokenError") {
    return {
      ok: false,
      result: {
        ok: false,
        error: "再ログインが必要です",
        needReauth: true,
      },
    };
  }
  return { ok: true, token: session.accessToken };
}

function validate(input: EventFormInput): string | null {
  if (!input.calendarId) return "カレンダーを選択してください";
  if (!input.summary.trim()) return "タイトルを入力してください";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return "日付の形式が不正です";
  if (!/^\d{2}:\d{2}$/.test(input.startHm)) return "開始時刻が不正です";
  if (!/^\d{2}:\d{2}$/.test(input.endHm)) return "終了時刻が不正です";

  const startIso = jstHmToUtcIso(input.date, input.startHm);
  const endIso = jstHmToUtcIso(input.date, input.endHm);
  if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
    return "終了は開始より後にしてください";
  }
  return null;
}

export async function createEventAction(input: EventFormInput): Promise<ActionResult> {
  const err = validate(input);
  if (err) return { ok: false, error: err };

  const tok = await requireAccessToken();
  if (!tok.ok) return tok.result;

  try {
    await gcalCreateEvent(tok.token, input.calendarId, {
      summary: input.summary,
      description: input.description,
      startIso: jstHmToUtcIso(input.date, input.startHm),
      endIso: jstHmToUtcIso(input.date, input.endHm),
    });
  } catch (e) {
    if (e instanceof GcalUnauthorizedError) {
      return { ok: false, error: "認証切れ。再ログインしてください", needReauth: true };
    }
    return { ok: false, error: (e as Error).message };
  }

  revalidatePath("/day");
  return { ok: true };
}

export async function updateEventAction(
  originalCalendarId: string,
  eventId: string,
  input: EventFormInput,
): Promise<ActionResult> {
  const err = validate(input);
  if (err) return { ok: false, error: err };

  const tok = await requireAccessToken();
  if (!tok.ok) return tok.result;

  try {
    // カレンダー変更があれば move → patch
    if (originalCalendarId !== input.calendarId) {
      await gcalMoveEvent(tok.token, originalCalendarId, input.calendarId, eventId);
    }
    await gcalPatchEvent(tok.token, input.calendarId, eventId, {
      summary: input.summary,
      description: input.description ?? "",
      startIso: jstHmToUtcIso(input.date, input.startHm),
      endIso: jstHmToUtcIso(input.date, input.endHm),
    });
  } catch (e) {
    if (e instanceof GcalUnauthorizedError) {
      return { ok: false, error: "認証切れ。再ログインしてください", needReauth: true };
    }
    return { ok: false, error: (e as Error).message };
  }

  revalidatePath("/day");
  return { ok: true };
}

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/" });
}
