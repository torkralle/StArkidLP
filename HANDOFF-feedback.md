# バグ報告・要望フォーム（2026-11-30 Phase 1 完了）

## API（Phase 2 のアプリ内フォームはこれを直接叩く）
- `POST https://st.arkid.jp/api/feedback`（`Content-Type: application/json`、CORS `*`、OPTIONS 204）。実装は `site-worker.js` の `handleFeedback`
- JSON: `app`(slug, 必須扱い) `appName` `type`(`bug`|`feature`|`other`) `message`(必須, 3000字まで) `email`(任意) `platform`(`ios`|`android`|`web`) `appVersion` `os` `screen` `lang` `url` `ua` `website`(ハニーポット。アプリからは送らないか空)
- 返り: 200 `{"ok":true}` / 400 `message_required`・`invalid_email`・`invalid_json` / 429 `rate_limited`（同 IP 1 分 5 件）/ 502 `notify_failed`
- 例: `curl -X POST https://st.arkid.jp/api/feedback -H 'Content-Type: application/json' -d '{"app":"komemi","appName":"コメミ","type":"bug","message":"[テスト送信] ...","platform":"ios","appVersion":"1.2.0","os":"iOS 18.1"}'`
- 本文に `[テスト送信]` を含めると Discord のタイトルに付く。準備確認は `curl -si -X OPTIONS .../api/feedback | grep x-feedback-ready`（1 なら Webhook あり）

- 匿名返信（2026-12-06）: `device_id` を付けると D1 `st-arkid-feedback` に控えて `ticket`（FB-XXXXXX）を返す。返信の取得 `GET /api/feedback/replies`・登録 `POST /api/feedback/reply`（Discord #💬バグ要望 の `!reply 本文`）。仕様は `~/WorkSpace/feedback-reply/HANDOFF.md`

## 配信と設定（はまりどころ）
- st.arkid.jp は Git 連携の Worker **`st-arkid-lp`**（route `st.arkid.jp/*`）。Actions が deploy する `starkid-lp`（workers.dev）と Pages は本番でない
- Webhook は `st-arkid-lp` の secret `FEEDBACK_WEBHOOK_URL`。送信先 Discord「僕は一人」お知らせ・通知 > `#💬バグ要望`（1576761969690550523、Webhook 名「St.Arkid フィードバック」）
- Web 側の部品: `/feedback/widget.js`・`widget.css`、共通ページ `/feedback/?app=<slug>&type=bug`。support.html 60 枚に設置済み

## Phase 2 残タスク
1. Flutter 全アプリに 1 タップのボトムシート型フォーム（種別チップ・本文・メール任意・送信）を共通パッケージ化して横展開。appVersion は package_info_plus、os は Platform で
2. アプリ内に support リンクが無いもの（lib に st.arkid.jp/apps が無い、目安）: anger-log futari-mahjong game-hitofude game-jintori game-kanji-battle gomi-no-hi impulse-cooldown interval-timer komemi kyotsu-countdown meal-log offline-eigo one-line-diary posture-reminder silent_camera subscription-tracker urge-surf woradi（ドリル系など pubspec が深い所は要再確認）
3. iMac `~/.config/store-reviews-discord/config.json` の `play_packages` に公開済み Play アプリを追加（今は空に近い）
4. 返信運用: Discord で届いたら 24h 以内にメール返信（info@st.arkid.jp）。メール無しなら投稿のスレッドで `!reply 本文`（アプリ内に届く）
- Web フォームの匿名返信（2026-12-06）: widget.js が送信時に localStorage `st_feedback_device_id`（32 桁 16 進）を作って `device_id` を付け、次に開いたとき `/api/feedback/replies` の返信をフォーム上に表示（未読は「新着」、既読は `st_feedback_seen_reply_id`）。短文はサーバーと同じ重み規則で送信前に止める。プライバシーポリシー 60 ページに「ご要望・不具合の送信」節（本文は返信のため保存、メールは保存しない）を追加（id `st-feedback-policy`、追記スクリプト ~/WorkSpace/feedback-reply/privacy_add.py）
