// 予定テンプレート: 型定義 + localStorage CRUD + 適用ロジック
// - DB は持たないので localStorage に永続化。SSR ガード必須。
// - 適用時には EventFormInput[] を生成し、呼び元 (Client) で createEventAction を順次呼ぶ。
// - 個別テンプレ (TemplateItem) と、複数の TemplateItem を束ねるセット (TemplateSet) を扱う。

import { shiftYmd } from "@/lib/date";
import type { EventFormInput, RecurrenceInput } from "@/lib/types";

const LS_KEY = "schedule:templates:v1";

export type TemplateItem = {
  id: string;
  name: string;          // テンプレ表示名 (例: "起床")
  summary: string;       // 投入時の予定タイトル
  startHm: string;       // "HH:mm"
  endHm: string;         // "HH:mm"
  /** 未指定なら適用時に primary などのフォールバックを使う */
  calendarId?: string;
  description?: string;
  /** 繰り返しを含むテンプレ。指定された場合は範囲先頭日 1 件だけ生成する */
  recurrence?: RecurrenceInput;
  /**
   * GCal の event colorId ("1"〜"11")。
   * 未指定 (undefined) ならカレンダー既定色。
   * 適用時はすべての日に同じ色が伝播する。
   */
  colorId?: string;
};

export type TemplateSet = {
  id: string;
  name: string;
  /** TemplateItem.id の配列 (参照方式)。削除されたテンプレは loadTemplates 時に掃除する */
  itemIds: string[];
};

/**
 * 1日テンプレに含まれる単一予定。
 * - id は 1日テンプレ内で一意。色同期の `tplId` として GCal に書かれる。
 * - 繰り返しは持たない (1日まるごと適用のシンプル化のため)
 */
export type DayTemplateItem = {
  id: string;
  summary: string;
  startHm: string;
  endHm: string;
  description?: string;
  calendarId?: string;
  colorId?: string;
};

/** 1日丸ごと適用するテンプレ。 */
export type DayTemplate = {
  id: string;
  name: string;
  items: DayTemplateItem[];
};

export type TemplateStore = {
  version: 1;
  items: TemplateItem[];
  sets: TemplateSet[];
  /** 1日テンプレ群。古いストアでは undefined / 空 */
  days: DayTemplate[];
};

const EMPTY_STORE: TemplateStore = { version: 1, items: [], sets: [], days: [] };

// ---------- localStorage I/O ----------

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function newId(): string {
  if (isBrowser() && typeof window.crypto?.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  // フォールバック (古い環境向け)
  return `tmpl_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/** 読み込み。壊れていたら空ストアを返す。SSR では常に空ストア。 */
export function loadTemplates(): TemplateStore {
  if (!isBrowser()) return cloneEmpty();
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (!raw) return cloneEmpty();
    const parsed = JSON.parse(raw) as unknown;
    if (!isTemplateStore(parsed)) return cloneEmpty();
    // 参照整合性のクリーンアップ: 削除されたテンプレ ID をセットから除去
    const validItemIds = new Set(parsed.items.map((i) => i.id));
    const cleanedSets = parsed.sets.map((s) => ({
      ...s,
      itemIds: s.itemIds.filter((id) => validItemIds.has(id)),
    }));
    // 旧データ互換: days が無ければ空配列で補完
    const days: DayTemplate[] = Array.isArray(parsed.days) ? parsed.days : [];
    return { version: 1, items: parsed.items, sets: cleanedSets, days };
  } catch {
    return cloneEmpty();
  }
}

/** 保存。SSR では何もしない。 */
export function saveTemplates(store: TemplateStore): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(LS_KEY, JSON.stringify(store));
  } catch {
    // quota 超過等は無視 (UI 側は別途エラー表示しても良いが、現状は握りつぶし)
  }
}

function cloneEmpty(): TemplateStore {
  return { version: 1, items: [], sets: [], days: [] };
}

function isTemplateStore(v: unknown): v is TemplateStore {
  if (!v || typeof v !== "object") return false;
  const s = v as Partial<TemplateStore>;
  if (s.version !== 1) return false;
  if (!Array.isArray(s.items)) return false;
  if (!Array.isArray(s.sets)) return false;
  // 軽い型チェックのみ。各 item の細かい検証は省略。
  return true;
}

// ---------- 個別テンプレ CRUD ----------

/** 個別テンプレを追加。id は自動採番。 */
export function addItem(
  store: TemplateStore,
  input: Omit<TemplateItem, "id">,
): TemplateStore {
  const item: TemplateItem = { ...input, id: newId() };
  return { ...store, items: [...store.items, item] };
}

/** 個別テンプレを更新。存在しなければ no-op。 */
export function updateItem(
  store: TemplateStore,
  id: string,
  patch: Partial<Omit<TemplateItem, "id">>,
): TemplateStore {
  return {
    ...store,
    items: store.items.map((i) => (i.id === id ? { ...i, ...patch } : i)),
  };
}

/** 個別テンプレを削除。依存するセットからも除去する。 */
export function removeItem(store: TemplateStore, id: string): TemplateStore {
  return {
    ...store,
    items: store.items.filter((i) => i.id !== id),
    sets: store.sets.map((s) => ({
      ...s,
      itemIds: s.itemIds.filter((x) => x !== id),
    })),
  };
}

// ---------- セット CRUD ----------

export function addSet(
  store: TemplateStore,
  input: Omit<TemplateSet, "id">,
): TemplateStore {
  // 存在しない itemId が混入していたら弾く
  const valid = new Set(store.items.map((i) => i.id));
  const itemIds = input.itemIds.filter((x) => valid.has(x));
  const set: TemplateSet = { ...input, itemIds, id: newId() };
  return { ...store, sets: [...store.sets, set] };
}

export function updateSet(
  store: TemplateStore,
  id: string,
  patch: Partial<Omit<TemplateSet, "id">>,
): TemplateStore {
  const valid = new Set(store.items.map((i) => i.id));
  return {
    ...store,
    sets: store.sets.map((s) => {
      if (s.id !== id) return s;
      const nextItemIds =
        patch.itemIds !== undefined
          ? patch.itemIds.filter((x) => valid.has(x))
          : s.itemIds;
      return { ...s, ...patch, itemIds: nextItemIds };
    }),
  };
}

export function removeSet(store: TemplateStore, id: string): TemplateStore {
  return { ...store, sets: store.sets.filter((s) => s.id !== id) };
}

// ---------- 1日テンプレ CRUD ----------

/** 1日テンプレを追加。各 item に id を採番する。 */
export function addDayTemplate(
  store: TemplateStore,
  input: Omit<DayTemplate, "id" | "items"> & { items: Omit<DayTemplateItem, "id">[] },
): TemplateStore {
  const day: DayTemplate = {
    id: newId(),
    name: input.name,
    items: input.items.map((it) => ({ ...it, id: newId() })),
  };
  return { ...store, days: [...store.days, day] };
}

/**
 * 1日テンプレを更新。
 * patch.items が指定された場合、既存 item は id を保つよう best-effort でマージする。
 * - 入力 item に id があれば既存 id をそのまま採用
 * - id が無ければ新規採番
 */
export function updateDayTemplate(
  store: TemplateStore,
  id: string,
  patch: {
    name?: string;
    items?: (Omit<DayTemplateItem, "id"> & { id?: string })[];
  },
): TemplateStore {
  return {
    ...store,
    days: store.days.map((d) => {
      if (d.id !== id) return d;
      const existingIds = new Set(d.items.map((i) => i.id));
      const nextItems =
        patch.items !== undefined
          ? patch.items.map((it) => {
              if (it.id && existingIds.has(it.id)) {
                return { ...it, id: it.id } as DayTemplateItem;
              }
              return { ...it, id: newId() } as DayTemplateItem;
            })
          : d.items;
      return { ...d, ...patch, items: nextItems };
    }),
  };
}

export function removeDayTemplate(store: TemplateStore, id: string): TemplateStore {
  return { ...store, days: store.days.filter((d) => d.id !== id) };
}

// ---------- 適用ロジック ----------

/**
 * YYYY-MM-DD (JST) の from..to (両端含む) を列挙。
 * to が from より過去なら空配列を返す。
 */
export function enumerateJstDates(fromYmd: string, toYmd: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromYmd)) return [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(toYmd)) return [];
  // 文字列比較で OK (ISO 形式の YYYY-MM-DD は辞書順 = 暦順)
  if (toYmd < fromYmd) return [];
  const out: string[] = [];
  let cur = fromYmd;
  // 無限ループ防止に上限 (366 * 5 ≒ 1830 日)
  let guard = 0;
  while (cur <= toYmd && guard < 2000) {
    out.push(cur);
    cur = shiftYmd(cur, 1);
    guard++;
  }
  return out;
}

/**
 * 個別テンプレを 1 件以上の EventFormInput に展開する。
 * - recurrence あり: dates[0] を起点に 1 件のみ生成 (RRULE で GCal が展開)
 * - recurrence なし: 各 date ごとに 1 件生成
 * - calendarId が未指定なら fallbackCalendarId を使う
 */
export function expandTemplateToDates(
  item: TemplateItem,
  dates: string[],
  fallbackCalendarId: string,
): EventFormInput[] {
  if (dates.length === 0) return [];
  const calendarId = item.calendarId || fallbackCalendarId;
  if (!calendarId) return [];

  const base = {
    calendarId,
    summary: item.summary,
    description: item.description,
    startHm: item.startHm,
    endHm: item.endHm,
    colorId: item.colorId,
    tplId: item.id,
  };

  if (item.recurrence) {
    return [{ ...base, date: dates[0], recurrence: item.recurrence }];
  }
  return dates.map((date) => ({ ...base, date }));
}

/**
 * 1日テンプレを展開。
 * 各 date × 各 item で 1 件ずつ EventFormInput を生成する。
 * - calendarId が未指定の item は fallbackCalendarId を使う
 * - 各 item の id を tplId として埋め込む (色同期用)
 */
export function expandDayTemplate(
  day: DayTemplate,
  dates: string[],
  fallbackCalendarId: string,
): EventFormInput[] {
  if (dates.length === 0) return [];
  const out: EventFormInput[] = [];
  for (const it of day.items) {
    const calendarId = it.calendarId || fallbackCalendarId;
    if (!calendarId) continue;
    for (const date of dates) {
      out.push({
        calendarId,
        summary: it.summary,
        description: it.description,
        startHm: it.startHm,
        endHm: it.endHm,
        date,
        colorId: it.colorId,
        tplId: it.id,
      });
    }
  }
  return out;
}

/** セットを展開。含まれる各 TemplateItem を expandTemplateToDates にかけて連結する。 */
export function expandSet(
  set: TemplateSet,
  items: TemplateItem[],
  dates: string[],
  fallbackCalendarId: string,
): EventFormInput[] {
  const byId = new Map(items.map((i) => [i.id, i] as const));
  const out: EventFormInput[] = [];
  for (const id of set.itemIds) {
    const item = byId.get(id);
    if (!item) continue;
    out.push(...expandTemplateToDates(item, dates, fallbackCalendarId));
  }
  return out;
}
