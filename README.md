# schedule

個人用日ビュースケジュールアプリ。Google Calendar と直接連携し、DB を持たずに Vercel 上で動く MVP。

## スタック

- Next.js 16 (App Router) / React 19 / TypeScript
- Auth.js v5 (Google OAuth, Calendar scope)
- Google Calendar API v3 (fetch 直叩き)
- Tailwind CSS + shadcn/ui ベースのコンポーネント

## セットアップ

```powershell
npm install
cp .env.local.example .env.local   # PowerShell なら: Copy-Item .env.local.example .env.local
npm run dev
```

`http://localhost:3000` を開く。

## Google OAuth 設定手順

1. [Google Cloud Console](https://console.cloud.google.com/) でプロジェクトを作成
2. **APIs & Services → Library** で「Google Calendar API」を有効化
3. **OAuth consent screen** を構成（External / 自分のメールをテストユーザーに追加）
4. **Credentials → Create credentials → OAuth client ID** を作成
   - Application type: **Web application**
   - Authorized redirect URIs:
     - `http://localhost:3000/api/auth/callback/google`
     - `https://<your-vercel-domain>/api/auth/callback/google`
5. クライアント ID / シークレットを `.env.local` の `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` に設定
6. `AUTH_SECRET` を `npx auth secret` で生成して設定

## Vercel デプロイ

- ランタイム: Node.js 24 / Fluid Compute（`vercel.ts` 参照）
- 環境変数（`AUTH_SECRET` / `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` / `NEXTAUTH_URL`）をプロジェクト設定に登録
- `NEXTAUTH_URL` は本番ドメインに差し替える

## 機能

- `/` ランディング（未ログインで Google サインインボタン、ログイン済みで `/day` リダイレクト）
- `/day?date=YYYY-MM-DD` 日ビュー（JST、24h タイムライン、カレンダー色付き）
- 前日 / 翌日 / 今日ナビ
- 新規予定モーダル（時刻 30 分刻み Select、カレンダー選択は localStorage 復元）
- 繰り返しイベントの**新規作成のみ**対応（毎日 / 毎週(曜日選択) / 毎月 / 毎年 + COUNT または UNTIL）
- 既存予定クリックで編集（タイトル / 時刻 / 説明 / カレンダー移動）
- 予定の削除（編集ダイアログの「削除」ボタン → 確認モーダル。繰り返しイベントは親丸ごと削除）
- アクセストークン失効時はリフレッシュ → 失敗時は `/` 戻し誘導

## 非対応 (YAGNI)

DnD / 被り検知 / 通知 / 繰り返しイベントの編集（このインスタンスだけ / 以降すべて / すべて は非対応。新規作成のみ）。
編集ダイアログから繰り返し由来のイベントを保存すると、Google Calendar 側では **そのインスタンスだけの修正** として扱われる（既存仕様の `patch` を変更していないため）。
削除は **単発 / 繰り返し親まるごと** のみ対応。「このインスタンスだけ削除」「以降すべて削除」は非対応。
