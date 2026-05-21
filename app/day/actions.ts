"use server";

import { auth, signOut } from "@/auth";
import {
  createEvent as gcalCreateEvent,
  deleteEvent as gcalDeleteEvent,
  moveEvent as gcalMoveEvent,
  patchEvent as gcalPatchEvent,
  propagateColorByTplId as gcalPropagateColorByTplId,
  GcalUnauthorizedError,
} from "@/lib/gcal";
import { jstHmToUtcIso } from "@/lib/date";
import { toRRuleStrings, validateRecurrence } from "@/lib/recurrence";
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

  // 繰り返し設定があれば検証 → RRULE 文字列化
  let recurrence: string[] | undefined;
  if (input.recurrence) {
    const recErr = validateRecurrence(input.recurrence);
    if (recErr) return { ok: false, error: recErr };
    recurrence = toRRuleStrings(input.recurrence);
  }

  const tok = await requireAccessToken();
  if (!tok.ok) return tok.result;

  try {
    await gcalCreateEvent(tok.token, input.calendarId, {
      summary: input.summary,
      description: input.description,
      startIso: jstHmToUtcIso(input.date, input.startHm),
      endIso: jstHmToUtcIso(input.date, input.endHm),
      recurrence,
      colorId: input.colorId || undefined,
      tplId: input.tplId,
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
      // input.colorId が undefined なら触らない / "" なら null 化してクリア / 真値ならその値
      colorId:
        input.colorId === undefined
          ? undefined
          : input.colorId || null,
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

export async function deleteEventAction(
  calendarId: string,
  eventId: string,
): Promise<ActionResult> {
  if (!calendarId) return { ok: false, error: "カレンダー ID が不正です" };
  if (!eventId) return { ok: false, error: "イベント ID が不正です" };

  const tok = await requireAccessToken();
  if (!tok.ok) return tok.result;

  try {
    await gcalDeleteEvent(tok.token, calendarId, eventId);
  } catch (e) {
    if (e instanceof GcalUnauthorizedError) {
      return { ok: false, error: "認証切れ。再ログインしてください", needReauth: true };
    }
    return { ok: false, error: (e as Error).message };
  }

  revalidatePath("/day");
  return { ok: true };
}

/**
 * 指定 tplId が付いた予定の色を全カレンダー横断で一括更新する。
 * - 「同じテンプレ由来の予定にも色を反映」フローで使う。
 * - colorId: 真値で上書き / null/空文字でカレンダー既定色に戻す
 */
export async function propagateColorByTplIdAction(
  tplId: string,
  colorId: string | null,
): Promise<
  | { ok: true; updated: number }
  | { ok: false; error: string; needReauth?: boolean }
> {
  if (!tplId) return { ok: false, error: "tplId が不正です" };

  const tok = await requireAccessToken();
  if (!tok.ok) {
    // requireAccessToken は失敗時に常に { ok:false, ... } を返す
    const r = tok.result as { ok: false; error: string; needReauth?: boolean };
    return r;
  }

  try {
    const updated = await gcalPropagateColorByTplId(
      tok.token,
      tplId,
      colorId || null,
    );
    revalidatePath("/day");
    return { ok: true, updated };
  } catch (e) {
    if (e instanceof GcalUnauthorizedError) {
      return { ok: false, error: "認証切れ。再ログインしてください", needReauth: true };
    }
    return { ok: false, error: (e as Error).message };
  }
}

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/" });
}
