# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## プロジェクト概要

個人用日ビュースケジュールアプリ。**DB を持たず Google Calendar API を直接叩く** MVP。Vercel 上で動かす前提。

## 開発コマンド

```bash
npm run dev        # Next.js dev server (http://localhost:3000)
npm run build      # 本番ビルド
npm run start      # ビルド成果物の起動
npm run lint       # next lint
npm run typecheck  # tsc --noEmit （型のみチェック、emit なし）
```

テストフレームワークは未導入（テストファイルなし）。

## 環境変数

`.env.local.example` 参照。`AUTH_SECRET` / `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` / `NEXTAUTH_URL` が必須。Google OAuth クライアントには `http://localhost:3000/api/auth/callback/google` を redirect URI として登録しておく必要がある。

## アーキテクチャ

### 全体方針
- **DB なし**。永続化はすべて Google Calendar 側。アプリ側はステートレス。
- **JST 固定**。URL の `?date=YYYY-MM-DD` は JST 暦日。GCal API へは `lib/date.ts` で UTC ISO に変換して投げる。
- **fetch 直叩き**。`googleapis` SDK は入れていない (`lib/gcal.ts` が薄いラッパ)。

### 認証 (`auth.ts`)
- Auth.js v5 (next-auth `5.0.0-beta.31`)、JWT セッション、DB アダプタなし。
- Google OAuth に `access_type=offline` + `prompt=consent` で refresh_token を取得し、`jwt` コールバック内で **期限切れ 30 秒前に自前で refresh** する（`refreshGoogleAccessToken`）。
- refresh 失敗時は `session.error = "RefreshAccessTokenError"` をセット。呼び元（page / action）はこれを見て `/` にリダイレクトする。

### ルーティング保護
- **ファイル名は `proxy.ts`（`middleware.ts` ではない）**。next-auth v5 の `auth()` ヘルパで `/day` 配下を保護し、未ログインなら `/` へリダイレクト。Next.js の middleware を編集する際はこのファイルを触ること。

### Server Actions (`app/day/actions.ts`)
- GCal の書き込み（create / update / move / delete）はここに集約。`requireAccessToken` でセッション検証 → `lib/gcal.ts` 呼び出し → `revalidatePath("/day")`。
- `GcalUnauthorizedError`（401）を捕まえたら `{ ok: false, needReauth: true }` を返す。UI 側で再ログイン誘導に使う。
- カレンダー変更を伴う update は **move → patch の順** で実行する。
- `deleteEventAction(calendarId, eventId)` は 404/410 を成功扱い（GCal 側で寛容処理）。

### Google Calendar ラッパ (`lib/gcal.ts`)
- `fetchEventsForDay` は **書き込み権限のあるカレンダーのみ** (`minAccessRole=writer`) を `Promise.allSettled` で並列取得。1 カレンダーの失敗は `failures` に集約し、他は返す。ただし **401 だけは throw して呼び元に伝える**（全カレンダーが死ぬため）。
- 終日イベントは JST 00:00 起点で UTC ISO に正規化（`mapRawEvent`）。
- 全書き込みは `timeZone: "Asia/Tokyo"` 付き。

### 日付ユーティリティ (`lib/date.ts`)
- JST 固定の暦日変換が集約されている。新しい日付処理は **絶対にここを経由する**（直接 `new Date(...).toLocaleString(...)` を書かない）。`jstHmToUtcIso` / `utcIsoToJstHm` / `jstDayRange` を使う。
- 時刻入力は `input[type=time]` で 1 分単位の任意入力（`step={60}`）。

### Client state
- 自前 store を 2 本持つ。どちらも `useSyncExternalStore` + module-level state（Redux/Zustand は入れていない）。
  - `components/dayDialogStore.ts`: 新規 / 編集イベントダイアログの開閉。`DayHeader` と `DayGrid`・`DayClock` から `dayDialog.openNew` / `openEdit` を呼ぶ。
  - `components/templateDialogStore.ts`: テンプレート管理 / 適用ダイアログの開閉。`templateDialog.openApply` / `openManage` / `close`。

### テンプレート機能 (`lib/templates.ts` + `components/TemplateApplyDialog.tsx` / `TemplateManagerDialog.tsx`)
- **localStorage 永続化**（key: `schedule:templates:v1`）。DB は持たない方針なのでテンプレも完全クライアント保存。SSR では常に空ストアを返す（`isBrowser()` ガード）。
- データ構造は 2 段: `TemplateItem`（単発予定の雛形 / 繰り返し付き可）と `TemplateSet`（`TemplateItem.id` の配列を持つ参照方式）。**`loadTemplates` で参照整合性をクリーンアップ**（削除済 id をセットから除去）するので、書き込み側は気にしなくて良い。
- 適用 (`TemplateApplyDialog`):
  - 日付範囲 `from..to` を `enumerateJstDates` で展開し、`expandTemplateToDates` / `expandSet` で `EventFormInput[]` を生成 → クライアントから `createEventAction` を**順次** await で呼ぶ（並列にしない: GCal レート対策 + 進捗表示のため）。
  - `recurrence` が付いたテンプレは **範囲先頭日だけに 1 件投入**（GCal 側で展開される）。
  - 個別テンプレで `calendarId` 未指定なら primary をフォールバック（`fallbackCalendarId`）。
  - ループ中に `needReauth` が出たら**即中断 → 1.2 秒後に `/` へ遷移**。それ以外のエラーは `progress.errors` に蓄積し続行。完了後に `router.refresh()`。
- 管理 (`TemplateManagerDialog`): CRUD を毎回 `saveTemplates` で即 localStorage に反映。繰り返しフォームは `EventDialog` の `RecurrenceFields` と同じ UI を内製。

### 24h 円型ビュー (`components/DayClock.tsx`)
- 0:00 を真上、時計回りに 24h を 1 周描画する SVG ビュー（6:00 右 / 12:00 下 / 18:00 左）。
- 同時刻で重なる予定は外側の同心リングへ **greedy packing**（`packIntoRings`、start 昇順で空いたリングに詰める）。
- 終日イベントは円の上に chip 行として別出し。
- 極端に短い予定でも見えるよう **最低 6 分の弧長** を保証 (`MIN_ARC_MIN`)。
- クリック / Enter で `dayDialog.openEdit`、ホバーで `position: fixed` のツールチップ。
- `lib/date.ts` の `utcIsoToJstMinutesOfDay` を使って当日分の表示時刻に正規化している。

### ページ構成
- `/` (`app/page.tsx`): ログイン済みなら `/day` へリダイレクト、未ログインで Google サインインボタン。
- `/day?date=YYYY-MM-DD` (`app/day/page.tsx`): 日ビュー本体。**Server Component で session・カレンダー・イベントを取得**し、`<DayView>`（Client）へ渡す。`<DayView>` 内で 24h タイムライン (`DayGrid`) と 円型ビュー (`DayClock`)、テンプレダイアログ群をマウントする。

### UI
- shadcn/ui ベースの自前コンポーネント（`components/ui/*`）。`components.json` あり、追加導入は shadcn CLI で。
- Tailwind の content スコープは `app/` `components/` `lib/` のみ（`tailwind.config.ts`）。

## スコープ外（YAGNI、明示的に非対応）

README で宣言済み: **DnD / 被り検知 / 通知 / 繰り返しイベントの編集**。

- **繰り返しイベントの新規作成のみ**解禁済み（`lib/recurrence.ts` + `EventDialog.tsx` 内 `<RecurrenceFields>`）。プリセットは「毎日 / 毎週(曜日選択) / 毎月 / 毎年」と「COUNT または UNTIL」。
- **編集 (このインスタンスだけ / 以降すべて / すべて) は依然として非対応**。`updateEventAction` → `patchEvent` は recurrence を触らないため、繰り返し由来のイベントを編集すると GCal 側ではそのインスタンスだけの override になる。
- **削除は単発 / 繰り返し親まるごとのみ対応**（`deleteEventAction` → `deleteEvent`、編集ダイアログから確認モーダル経由）。インスタンス単位 / 以降すべての削除は引き続き非対応。
- これらの機能追加を求められた場合は、まず README とこのファイルの方針を再確認すること。

## Vercel 関連の注意

README には「ランタイム: Node.js 24 / Fluid Compute（`vercel.ts` 参照）」と書かれているが、直近のコミット `842d91e` で `vercel.ts` は削除されている（invalid だったため）。現状は `vercel.json` も `vercel.ts` も無く、Vercel のデフォルト設定で動かす想定。
