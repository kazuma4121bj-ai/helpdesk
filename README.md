# 社内ヘルプデスク Q&A（Azureなし / Netlify版）

Azureが使えない前提で、**静的サイト + サーバレス関数**で Teams へ投稿します。

## まず何から？（最短手順）
### 1) Teams Workflows で Webhook URL を発行
- チャンネル → Workflows → 「When a Teams webhook request is received」
- チャンネル投稿のステップを追加
- 保存 → **HTTP POST URL** をコピー

### 2) このフォルダを GitHub に置く
リポジトリ直下に以下が見える状態にします：
- index.html / admin.html / css / js / data / netlify / netlify.toml

### 3) Netlify にデプロイ（Git連携）
- Netlify → Add new site → Import from Git
- Publish directory: `.`
- Functions directory: `netlify/functions`

### 4) Netlify の環境変数を設定
Netlify Site settings → Environment variables：
- `TEAMS_WORKFLOW_WEBHOOK_URL` = Teams の HTTP POST URL

### 5) 動作確認
サイト → 質問送信 → Teamsチャンネルに投稿

## 注意（大事）
- このNetlify版は Microsoft SSO（Entra ID）を入れていないため、送信者情報は `unknown` になります。
- 管理画面（admin.html）は認証保護していません。運用時は GitHub で編集するか、別途保護が必要です。
