"use client";

// テンプレートの CRUD UI。
// - 個別テンプレ: 一覧 + 追加 / 編集 / 削除
// - セットテンプレ: 一覧 + 追加 / 編集 / 削除 (個別テンプレからチェックで組成)
// 変更は即 localStorage に反映する。

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  templateDialog,
  useTemplateDialog,
} from "@/components/templateDialogStore";
import {
  addDayTemplate,
  addItem,
  addSet,
  loadTemplates,
  removeDayTemplate,
  removeItem,
  removeSet,
  saveTemplates,
  updateDayTemplate,
  updateItem,
  updateSet,
  type DayTemplate,
  type DayTemplateItem,
  type TemplateItem,
  type TemplateSet,
  type TemplateStore,
} from "@/lib/templates";
import { shiftYmd } from "@/lib/date";
import type {
  CalendarSummary,
  RecurrenceByDay,
  RecurrenceFreq,
  RecurrenceInput,
} from "@/lib/types";
import { EVENT_COLORS } from "@/lib/eventColors";
import { cn } from "@/lib/utils";
import { propagateColorByTplIdAction } from "@/app/day/actions";

export function TemplateManagerDialog() {
  const state = useTemplateDialog();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [store, setStore] = useState<TemplateStore>({
    version: 1,
    items: [],
    sets: [],
    days: [],
  });
  const [view, setView] = useState<View>({ kind: "list" });

  // dialog を開くたびに localStorage から読み直す
  useEffect(() => {
    if (state.open && state.mode === "manage") {
      setStore(loadTemplates());
      setView({ kind: "list" });
    }
  }, [state.open, state.open && state.mode]);

  if (!state.open || state.mode !== "manage") return null;

  const calendars = state.calendars;
  const baseDate = state.date;

  const persist = (next: TemplateStore) => {
    setStore(next);
    saveTemplates(next);
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) templateDialog.close();
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>テンプレート管理</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 max-h-[70vh] overflow-y-auto pr-1">
          {view.kind === "list" && (
            <ListView
              store={store}
              onEditItem={(item) => setView({ kind: "editItem", item })}
              onNewItem={() => setView({ kind: "newItem" })}
              onDeleteItem={(id) => persist(removeItem(store, id))}
              onEditSet={(set) => setView({ kind: "editSet", set })}
              onNewSet={() => setView({ kind: "newSet" })}
              onDeleteSet={(id) => persist(removeSet(store, id))}
              onEditDay={(day) => setView({ kind: "editDay", day })}
              onNewDay={() => setView({ kind: "newDay" })}
              onDeleteDay={(id) => persist(removeDayTemplate(store, id))}
            />
          )}

          {(view.kind === "newItem" || view.kind === "editItem") && (
            <ItemForm
              baseDate={baseDate}
              calendars={calendars}
              initial={view.kind === "editItem" ? view.item : undefined}
              onCancel={() => setView({ kind: "list" })}
              onSubmit={(input, propagateColor) => {
                const next =
                  view.kind === "editItem"
                    ? updateItem(store, view.item.id, input)
                    : addItem(store, input);
                persist(next);
                // 編集時のみ: 色が変わって propagateColor ON なら既存予定にも横断反映
                if (
                  view.kind === "editItem" &&
                  propagateColor &&
                  (view.item.colorId ?? null) !== (input.colorId ?? null)
                ) {
                  const tplId = view.item.id;
                  const nextColor = input.colorId ?? null;
                  startTransition(async () => {
                    const res = await propagateColorByTplIdAction(tplId, nextColor);
                    if (!res.ok && res.needReauth) {
                      router.push("/");
                      return;
                    }
                    router.refresh();
                  });
                }
                setView({ kind: "list" });
              }}
            />
          )}

          {(view.kind === "newSet" || view.kind === "editSet") && (
            <SetForm
              items={store.items}
              initial={view.kind === "editSet" ? view.set : undefined}
              onCancel={() => setView({ kind: "list" })}
              onSubmit={(input) => {
                const next =
                  view.kind === "editSet"
                    ? updateSet(store, view.set.id, input)
                    : addSet(store, input);
                persist(next);
                setView({ kind: "list" });
              }}
            />
          )}

          {(view.kind === "newDay" || view.kind === "editDay") && (
            <DayForm
              calendars={calendars}
              initial={view.kind === "editDay" ? view.day : undefined}
              onCancel={() => setView({ kind: "list" })}
              onSubmit={(input, colorChanges) => {
                if (view.kind === "editDay") {
                  const next = updateDayTemplate(store, view.day.id, input);
                  persist(next);
                  // 色変更があった item を tplId 単位で横断 patch
                  if (colorChanges.length > 0) {
                    startTransition(async () => {
                      for (const { tplId, colorId } of colorChanges) {
                        const res = await propagateColorByTplIdAction(tplId, colorId);
                        if (!res.ok && res.needReauth) {
                          router.push("/");
                          return;
                        }
                      }
                      router.refresh();
                    });
                  }
                } else {
                  const next = addDayTemplate(store, input);
                  persist(next);
                }
                setView({ kind: "list" });
              }}
            />
          )}
        </div>

        {view.kind === "list" && (
          <DialogFooter>
            <Button variant="outline" onClick={() => templateDialog.close()}>
              閉じる
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------- 内部 view 状態 ----------

type View =
  | { kind: "list" }
  | { kind: "newItem" }
  | { kind: "editItem"; item: TemplateItem }
  | { kind: "newSet" }
  | { kind: "editSet"; set: TemplateSet }
  | { kind: "newDay" }
  | { kind: "editDay"; day: DayTemplate };

// ---------- 一覧 ----------

function ListView({
  store,
  onEditItem,
  onNewItem,
  onDeleteItem,
  onEditSet,
  onNewSet,
  onDeleteSet,
  onEditDay,
  onNewDay,
  onDeleteDay,
}: {
  store: TemplateStore;
  onEditItem: (item: TemplateItem) => void;
  onNewItem: () => void;
  onDeleteItem: (id: string) => void;
  onEditSet: (set: TemplateSet) => void;
  onNewSet: () => void;
  onDeleteSet: (id: string) => void;
  onEditDay: (day: DayTemplate) => void;
  onNewDay: () => void;
  onDeleteDay: (id: string) => void;
}) {
  const itemById = useMemo(
    () => new Map(store.items.map((i) => [i.id, i] as const)),
    [store.items],
  );

  return (
    <div className="grid gap-4">
      <section className="grid gap-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">1日テンプレート</h3>
          <Button size="sm" variant="outline" onClick={onNewDay}>
            <Plus className="h-4 w-4" />
            追加
          </Button>
        </div>
        {store.days.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            まだ 1 日テンプレがありません。「追加」または DayHeader の「この日をテンプレ化」から作成できます。
          </p>
        ) : (
          <ul className="grid gap-1">
            {store.days.map((d) => (
              <li
                key={d.id}
                className="flex items-center gap-2 rounded-md border px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{d.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {d.items.length} 件
                  </div>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => onEditDay(d)}
                  aria-label="編集"
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => {
                    if (
                      typeof window !== "undefined" &&
                      window.confirm(`「${d.name}」を削除しますか?`)
                    ) {
                      onDeleteDay(d.id);
                    }
                  }}
                  aria-label="削除"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">個別テンプレート</h3>
          <Button size="sm" variant="outline" onClick={onNewItem}>
            <Plus className="h-4 w-4" />
            追加
          </Button>
        </div>
        {store.items.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            まだテンプレートがありません。「追加」から作成してください。
          </p>
        ) : (
          <ul className="grid gap-1">
            {store.items.map((it) => {
              const colorBg = it.colorId
                ? EVENT_COLORS.find((c) => c.id === it.colorId)?.background
                : undefined;
              return (
              <li
                key={it.id}
                className="flex items-center gap-2 rounded-md border px-3 py-2"
              >
                {colorBg && (
                  <span
                    className="inline-block h-3 w-3 rounded-sm shrink-0"
                    style={{ backgroundColor: colorBg }}
                    aria-hidden
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{it.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {it.startHm}–{it.endHm} / {it.summary}
                    {it.recurrence ? "  (繰り返し)" : ""}
                  </div>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => onEditItem(it)}
                  aria-label="編集"
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => {
                    if (
                      typeof window !== "undefined" &&
                      window.confirm(`「${it.name}」を削除しますか?`)
                    ) {
                      onDeleteItem(it.id);
                    }
                  }}
                  aria-label="削除"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="grid gap-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">セット</h3>
          <Button
            size="sm"
            variant="outline"
            onClick={onNewSet}
            disabled={store.items.length === 0}
          >
            <Plus className="h-4 w-4" />
            セット追加
          </Button>
        </div>
        {store.sets.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            セットはまだありません。複数テンプレをまとめて投入したいときに使います。
          </p>
        ) : (
          <ul className="grid gap-1">
            {store.sets.map((s) => (
              <li
                key={s.id}
                className="flex items-center gap-2 rounded-md border px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{s.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {s.itemIds
                      .map((id) => itemById.get(id)?.name ?? "(削除済)")
                      .join(", ") || "(空)"}
                  </div>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => onEditSet(s)}
                  aria-label="編集"
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => {
                    if (
                      typeof window !== "undefined" &&
                      window.confirm(`セット「${s.name}」を削除しますか?`)
                    ) {
                      onDeleteSet(s.id);
                    }
                  }}
                  aria-label="削除"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ---------- 個別テンプレ フォーム ----------

type RecurrenceFreqOrNone = "NONE" | RecurrenceFreq;

function ItemForm({
  baseDate,
  calendars,
  initial,
  onCancel,
  onSubmit,
}: {
  baseDate: string;
  calendars: CalendarSummary[];
  initial?: TemplateItem;
  onCancel: () => void;
  /** propagateColor: 編集時のみ意味あり。色を既存予定に横断反映するか */
  onSubmit: (input: Omit<TemplateItem, "id">, propagateColor: boolean) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [summary, setSummary] = useState(initial?.summary ?? "");
  const [startHm, setStartHm] = useState(initial?.startHm ?? "07:00");
  const [endHm, setEndHm] = useState(initial?.endHm ?? "07:30");
  const [description, setDescription] = useState(initial?.description ?? "");
  // "" は「未指定 (適用時に primary フォールバック)」
  const [calendarId, setCalendarId] = useState<string>(initial?.calendarId ?? "");
  // null = カレンダー既定色 / "1"..."11" = GCal の event colorId
  const [colorId, setColorId] = useState<string | null>(initial?.colorId ?? null);
  // 編集時のみ: 色を既存予定にも反映するか (色を変更したときだけ意味を持つ)
  const [propagateColor, setPropagateColor] = useState(true);

  // 繰り返し
  const initRec = initial?.recurrence;
  const [recFreq, setRecFreq] = useState<RecurrenceFreqOrNone>(
    initRec?.freq ?? "NONE",
  );
  const [recByDay, setRecByDay] = useState<RecurrenceByDay[]>(
    initRec?.byDay ?? [],
  );
  const [recEndKind, setRecEndKind] = useState<"none" | "count" | "until">(
    initRec?.end.kind ?? "none",
  );
  const [recCount, setRecCount] = useState<string>(
    initRec?.end.kind === "count" ? String(initRec.end.count) : "10",
  );
  const [recUntilYmd, setRecUntilYmd] = useState<string>(
    initRec?.end.kind === "until" ? initRec.end.untilYmd : shiftYmd(baseDate, 90),
  );

  const [error, setError] = useState<string | null>(null);

  const buildRecurrence = (): RecurrenceInput | undefined => {
    if (recFreq === "NONE") return undefined;
    const end: RecurrenceInput["end"] =
      recEndKind === "count"
        ? { kind: "count", count: Number(recCount) }
        : recEndKind === "until"
          ? { kind: "until", untilYmd: recUntilYmd }
          : { kind: "none" };
    return {
      freq: recFreq,
      byDay: recFreq === "WEEKLY" ? recByDay : undefined,
      end,
    };
  };

  const submit = () => {
    setError(null);
    if (!name.trim()) return setError("テンプレ名を入力してください");
    if (!summary.trim()) return setError("予定タイトルを入力してください");
    if (!/^\d{2}:\d{2}$/.test(startHm)) return setError("開始時刻が不正です");
    if (!/^\d{2}:\d{2}$/.test(endHm)) return setError("終了時刻が不正です");
    if (endHm <= startHm) return setError("終了は開始より後にしてください");

    onSubmit(
      {
        name: name.trim(),
        summary: summary.trim(),
        startHm,
        endHm,
        description: description.trim() ? description : undefined,
        calendarId: calendarId || undefined,
        recurrence: buildRecurrence(),
        colorId: colorId ?? undefined,
      },
      propagateColor,
    );
  };

  return (
    <div className="grid gap-3">
      <h3 className="text-sm font-semibold">
        {initial ? "テンプレートを編集" : "テンプレートを追加"}
      </h3>

      <div className="grid gap-1.5">
        <Label htmlFor="tpl-name">テンプレ名</Label>
        <Input
          id="tpl-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="例: 起床 / 昼食 / 就寝"
          autoFocus
        />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="tpl-summary">予定タイトル</Label>
        <Input
          id="tpl-summary"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          placeholder="GCal に表示されるタイトル"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="tpl-start">開始</Label>
          <Input
            id="tpl-start"
            type="time"
            value={startHm}
            onChange={(e) => setStartHm(e.target.value)}
            step={60}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="tpl-end">終了</Label>
          <Input
            id="tpl-end"
            type="time"
            value={endHm}
            onChange={(e) => setEndHm(e.target.value)}
            step={60}
          />
        </div>
      </div>

      <div className="grid gap-1.5">
        <Label>カレンダー</Label>
        <Select
          value={calendarId || "__unset__"}
          onValueChange={(v) => setCalendarId(v === "__unset__" ? "" : v)}
        >
          <SelectTrigger>
            <SelectValue placeholder="カレンダーを選択" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__unset__">
              <span className="text-muted-foreground">
                未指定 (適用時に primary を使う)
              </span>
            </SelectItem>
            {calendars.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                <span className="inline-flex items-center gap-2">
                  <span
                    className="inline-block h-3 w-3 rounded-sm"
                    style={{ backgroundColor: c.backgroundColor ?? "#4f46e5" }}
                  />
                  {c.summary}
                  {c.primary && (
                    <span className="text-xs text-muted-foreground">
                      (primary)
                    </span>
                  )}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1.5">
        <Label>色</Label>
        <TemplateColorPicker
          value={colorId}
          onChange={setColorId}
          calendarColor={
            calendars.find((c) => c.id === calendarId)?.backgroundColor
          }
        />
        {initial && (initial.colorId ?? null) !== colorId && (
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={propagateColor}
              onChange={(e) => setPropagateColor(e.target.checked)}
            />
            このテンプレで作成済みの予定にも色を反映する
          </label>
        )}
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="tpl-desc">説明</Label>
        <Textarea
          id="tpl-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="任意"
          rows={2}
        />
      </div>

      <RecurrenceFields
        freq={recFreq}
        onFreqChange={setRecFreq}
        byDay={recByDay}
        onByDayChange={setRecByDay}
        endKind={recEndKind}
        onEndKindChange={setRecEndKind}
        count={recCount}
        onCountChange={setRecCount}
        untilYmd={recUntilYmd}
        onUntilYmdChange={setRecUntilYmd}
      />

      {error && <div className="text-sm text-destructive">{error}</div>}

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          キャンセル
        </Button>
        <Button onClick={submit}>{initial ? "更新" : "追加"}</Button>
      </div>
    </div>
  );
}

// ---------- セット フォーム ----------

function SetForm({
  items,
  initial,
  onCancel,
  onSubmit,
}: {
  items: TemplateItem[];
  initial?: TemplateSet;
  onCancel: () => void;
  onSubmit: (input: Omit<TemplateSet, "id">) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [selected, setSelected] = useState<Set<string>>(
    new Set(initial?.itemIds ?? []),
  );
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const submit = () => {
    setError(null);
    if (!name.trim()) return setError("セット名を入力してください");
    if (selected.size === 0)
      return setError("テンプレを 1 件以上選択してください");
    // items の並び順を保つ
    const ordered = items.filter((i) => selected.has(i.id)).map((i) => i.id);
    onSubmit({ name: name.trim(), itemIds: ordered });
  };

  return (
    <div className="grid gap-3">
      <h3 className="text-sm font-semibold">
        {initial ? "セットを編集" : "セットを追加"}
      </h3>

      <div className="grid gap-1.5">
        <Label htmlFor="set-name">セット名</Label>
        <Input
          id="set-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="例: 平日ルーティン"
          autoFocus
        />
      </div>

      <div className="grid gap-1.5">
        <Label>含めるテンプレ</Label>
        <div className="grid gap-1 rounded-md border p-2 max-h-64 overflow-y-auto">
          {items.map((it) => (
            <label
              key={it.id}
              className="flex items-center gap-2 text-sm rounded px-1 py-0.5 hover:bg-accent/40"
            >
              <input
                type="checkbox"
                checked={selected.has(it.id)}
                onChange={() => toggle(it.id)}
              />
              <span className="font-medium">{it.name}</span>
              <span className="text-xs text-muted-foreground">
                {it.startHm}–{it.endHm}
              </span>
            </label>
          ))}
        </div>
      </div>

      {error && <div className="text-sm text-destructive">{error}</div>}

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          キャンセル
        </Button>
        <Button onClick={submit}>{initial ? "更新" : "追加"}</Button>
      </div>
    </div>
  );
}

// ---------- 1日テンプレ フォーム ----------

type DayItemDraft = {
  /** 既存 item の id (新規は undefined) */
  existingId?: string;
  summary: string;
  startHm: string;
  endHm: string;
  description: string;
  calendarId: string; // "" は未指定 (適用時に primary フォールバック)
  colorId: string | null;
};

function DayForm({
  calendars,
  initial,
  onCancel,
  onSubmit,
}: {
  calendars: CalendarSummary[];
  initial?: DayTemplate;
  onCancel: () => void;
  /**
   * onSubmit:
   * - input: addDayTemplate / updateDayTemplate に渡す形
   * - colorChanges: 編集時のみ、色が変わった既存 item の tplId と新しい colorId
   */
  onSubmit: (
    input: { name: string; items: (Omit<DayTemplateItem, "id"> & { id?: string })[] },
    colorChanges: { tplId: string; colorId: string | null }[],
  ) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [drafts, setDrafts] = useState<DayItemDraft[]>(
    initial?.items.map((it) => ({
      existingId: it.id,
      summary: it.summary,
      startHm: it.startHm,
      endHm: it.endHm,
      description: it.description ?? "",
      calendarId: it.calendarId ?? "",
      colorId: it.colorId ?? null,
    })) ?? [],
  );
  const [propagateColor, setPropagateColor] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 元の colorId を id で引ける表 (色変更検出用)
  const originalColorById = useMemo(() => {
    const m = new Map<string, string | null>();
    initial?.items.forEach((it) => m.set(it.id, it.colorId ?? null));
    return m;
  }, [initial]);

  const addRow = () =>
    setDrafts((prev) => [
      ...prev,
      {
        summary: "",
        startHm: "09:00",
        endHm: "10:00",
        description: "",
        calendarId: "",
        colorId: null,
      },
    ]);

  const updateRow = (idx: number, patch: Partial<DayItemDraft>) =>
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));

  const removeRow = (idx: number) =>
    setDrafts((prev) => prev.filter((_, i) => i !== idx));

  const submit = () => {
    setError(null);
    if (!name.trim()) return setError("テンプレ名を入力してください");
    if (drafts.length === 0) return setError("予定を 1 件以上追加してください");
    for (const d of drafts) {
      if (!d.summary.trim()) return setError("各予定にタイトルが必要です");
      if (!/^\d{2}:\d{2}$/.test(d.startHm)) return setError("開始時刻が不正です");
      if (!/^\d{2}:\d{2}$/.test(d.endHm)) return setError("終了時刻が不正です");
      if (d.endHm <= d.startHm) return setError("終了は開始より後にしてください");
    }

    const items = drafts.map((d) => ({
      id: d.existingId, // 既存 id は保持
      summary: d.summary.trim(),
      startHm: d.startHm,
      endHm: d.endHm,
      description: d.description.trim() ? d.description.trim() : undefined,
      calendarId: d.calendarId || undefined,
      colorId: d.colorId ?? undefined,
    }));

    // 色変更検出 (編集モードのみ)
    const colorChanges: { tplId: string; colorId: string | null }[] = [];
    if (initial && propagateColor) {
      for (const d of drafts) {
        if (!d.existingId) continue;
        const before = originalColorById.get(d.existingId) ?? null;
        const after = d.colorId ?? null;
        if (before !== after) {
          colorChanges.push({ tplId: d.existingId, colorId: after });
        }
      }
    }

    onSubmit({ name: name.trim(), items }, colorChanges);
  };

  const hasColorChanges =
    !!initial &&
    drafts.some(
      (d) =>
        d.existingId &&
        (originalColorById.get(d.existingId) ?? null) !== (d.colorId ?? null),
    );

  return (
    <div className="grid gap-3">
      <h3 className="text-sm font-semibold">
        {initial ? "1日テンプレを編集" : "1日テンプレを追加"}
      </h3>

      <div className="grid gap-1.5">
        <Label htmlFor="day-name">テンプレ名</Label>
        <Input
          id="day-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="例: 平日ルーティン"
          autoFocus
        />
      </div>

      <div className="grid gap-2">
        <div className="flex items-center justify-between">
          <Label>予定</Label>
          <Button size="sm" variant="outline" onClick={addRow}>
            <Plus className="h-4 w-4" />
            予定を追加
          </Button>
        </div>
        {drafts.length === 0 && (
          <p className="text-xs text-muted-foreground">
            まだ予定がありません。「予定を追加」から行を追加してください。
          </p>
        )}
        <div className="grid gap-2">
          {drafts.map((d, idx) => (
            <DayItemRow
              key={idx}
              draft={d}
              calendars={calendars}
              onChange={(patch) => updateRow(idx, patch)}
              onRemove={() => removeRow(idx)}
            />
          ))}
        </div>
      </div>

      {initial && hasColorChanges && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={propagateColor}
            onChange={(e) => setPropagateColor(e.target.checked)}
          />
          このテンプレで作成済みの予定にも色を反映する
        </label>
      )}

      {error && <div className="text-sm text-destructive">{error}</div>}

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          キャンセル
        </Button>
        <Button onClick={submit}>{initial ? "更新" : "追加"}</Button>
      </div>
    </div>
  );
}

function DayItemRow({
  draft,
  calendars,
  onChange,
  onRemove,
}: {
  draft: DayItemDraft;
  calendars: CalendarSummary[];
  onChange: (patch: Partial<DayItemDraft>) => void;
  onRemove: () => void;
}) {
  const selectedCal = calendars.find((c) => c.id === draft.calendarId);
  return (
    <div className="grid gap-2 rounded-md border p-3">
      <div className="grid gap-1.5">
        <Input
          value={draft.summary}
          onChange={(e) => onChange({ summary: e.target.value })}
          placeholder="予定タイトル"
        />
      </div>
      <div className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
        <div className="grid gap-1.5">
          <Label className="text-xs">開始</Label>
          <Input
            type="time"
            value={draft.startHm}
            onChange={(e) => onChange({ startHm: e.target.value })}
            step={60}
          />
        </div>
        <div className="grid gap-1.5">
          <Label className="text-xs">終了</Label>
          <Input
            type="time"
            value={draft.endHm}
            onChange={(e) => onChange({ endHm: e.target.value })}
            step={60}
          />
        </div>
        <Button
          size="icon"
          variant="ghost"
          onClick={onRemove}
          aria-label="この予定を削除"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      <div className="grid gap-1.5">
        <Label className="text-xs">カレンダー</Label>
        <Select
          value={draft.calendarId || "__unset__"}
          onValueChange={(v) =>
            onChange({ calendarId: v === "__unset__" ? "" : v })
          }
        >
          <SelectTrigger>
            <SelectValue placeholder="カレンダーを選択" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__unset__">
              <span className="text-muted-foreground">
                未指定 (適用時に primary を使う)
              </span>
            </SelectItem>
            {calendars.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                <span className="inline-flex items-center gap-2">
                  <span
                    className="inline-block h-3 w-3 rounded-sm"
                    style={{ backgroundColor: c.backgroundColor ?? "#4f46e5" }}
                  />
                  {c.summary}
                  {c.primary && (
                    <span className="text-xs text-muted-foreground">
                      (primary)
                    </span>
                  )}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1.5">
        <Label className="text-xs">色</Label>
        <TemplateColorPicker
          value={draft.colorId}
          onChange={(v) => onChange({ colorId: v })}
          calendarColor={selectedCal?.backgroundColor}
        />
      </div>
    </div>
  );
}

// ---------- 色ピッカー (EventDialog 内のものと同じ作り) ----------

function TemplateColorPicker({
  value,
  onChange,
  calendarColor,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  calendarColor: string | undefined;
}) {
  const defaultBg = calendarColor ?? "#4f46e5";
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => onChange(null)}
        title="カレンダー既定"
        aria-label="カレンダー既定色"
        aria-pressed={value === null}
        className={cn(
          "h-7 w-7 rounded-full border-2 flex items-center justify-center transition-colors",
          value === null ? "border-foreground" : "border-transparent hover:border-muted-foreground",
        )}
      >
        <span
          className="h-5 w-5 rounded-full"
          style={{ backgroundColor: defaultBg }}
        />
      </button>
      {EVENT_COLORS.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => onChange(c.id)}
          title={c.label}
          aria-label={c.label}
          aria-pressed={value === c.id}
          className={cn(
            "h-7 w-7 rounded-full border-2 transition-colors",
            value === c.id ? "border-foreground" : "border-transparent hover:border-muted-foreground",
          )}
          style={{ backgroundColor: c.background }}
        />
      ))}
    </div>
  );
}

// ---------- 繰り返しフォーム (EventDialog の RecurrenceFields と同じ作り) ----------

const FREQ_LABEL: Record<RecurrenceFreqOrNone, string> = {
  NONE: "繰り返さない",
  DAILY: "毎日",
  WEEKLY: "毎週",
  MONTHLY: "毎月",
  YEARLY: "毎年",
};

const BYDAY_LABEL: { value: RecurrenceByDay; label: string }[] = [
  { value: "MO", label: "月" },
  { value: "TU", label: "火" },
  { value: "WE", label: "水" },
  { value: "TH", label: "木" },
  { value: "FR", label: "金" },
  { value: "SA", label: "土" },
  { value: "SU", label: "日" },
];

function RecurrenceFields({
  freq,
  onFreqChange,
  byDay,
  onByDayChange,
  endKind,
  onEndKindChange,
  count,
  onCountChange,
  untilYmd,
  onUntilYmdChange,
}: {
  freq: RecurrenceFreqOrNone;
  onFreqChange: (v: RecurrenceFreqOrNone) => void;
  byDay: RecurrenceByDay[];
  onByDayChange: (v: RecurrenceByDay[]) => void;
  endKind: "none" | "count" | "until";
  onEndKindChange: (v: "none" | "count" | "until") => void;
  count: string;
  onCountChange: (v: string) => void;
  untilYmd: string;
  onUntilYmdChange: (v: string) => void;
}) {
  const toggleByDay = (d: RecurrenceByDay) => {
    if (byDay.includes(d)) {
      onByDayChange(byDay.filter((x) => x !== d));
    } else {
      onByDayChange([...byDay, d]);
    }
  };

  return (
    <div className="grid gap-2 rounded-md border p-3">
      <div className="grid gap-1.5">
        <Label>繰り返し</Label>
        <Select
          value={freq}
          onValueChange={(v) => onFreqChange(v as RecurrenceFreqOrNone)}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(FREQ_LABEL) as RecurrenceFreqOrNone[]).map((k) => (
              <SelectItem key={k} value={k}>
                {FREQ_LABEL[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {freq === "WEEKLY" && (
        <div className="grid gap-1.5">
          <Label>曜日</Label>
          <div className="flex flex-wrap gap-1">
            {BYDAY_LABEL.map((d) => {
              const active = byDay.includes(d.value);
              return (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => toggleByDay(d.value)}
                  className={
                    "h-8 w-8 rounded-md border text-sm " +
                    (active
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background hover:bg-accent")
                  }
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {freq !== "NONE" && (
        <div className="grid gap-1.5">
          <Label>終了条件</Label>
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="tpl-rec-end"
                checked={endKind === "none"}
                onChange={() => onEndKindChange("none")}
              />
              なし (無期限)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="tpl-rec-end"
                checked={endKind === "count"}
                onChange={() => onEndKindChange("count")}
              />
              回数:
              <Input
                type="number"
                min={1}
                max={999}
                value={count}
                onChange={(e) => onCountChange(e.target.value)}
                onFocus={() => onEndKindChange("count")}
                className="w-20"
              />
              回
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="tpl-rec-end"
                checked={endKind === "until"}
                onChange={() => onEndKindChange("until")}
              />
              日付まで:
              <Input
                type="date"
                value={untilYmd}
                onChange={(e) => onUntilYmdChange(e.target.value)}
                onFocus={() => onEndKindChange("until")}
                className="w-40"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
