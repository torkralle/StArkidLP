-- プッシュ通知の宛先（StArkidLP の D1 st-arkid-feedback に追加。migrations-feedback/0003_push.sql として入れる）
-- device_id は FB と同じ st_feedback_device_id。FB 返信 → 端末トークンを直接引ける
CREATE TABLE IF NOT EXISTS push_token (
  device_id TEXT NOT NULL,
  app TEXT NOT NULL,              -- st.arkid.jp/apps/<slug>
  platform TEXT NOT NULL,         -- ios | android
  token TEXT NOT NULL,            -- FCM 登録トークン
  project TEXT NOT NULL,          -- starkid-push-N（apps.json と一致させる）
  lang TEXT,
  reply INTEGER NOT NULL DEFAULT 1,  -- 返信の通知
  news INTEGER NOT NULL DEFAULT 0,   -- お知らせの通知（明示 ON のみ）
  app_version TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (device_id, app)
);
CREATE INDEX IF NOT EXISTS push_token_app ON push_token(app, lang);
CREATE INDEX IF NOT EXISTS push_token_token ON push_token(token);

CREATE TABLE IF NOT EXISTS push_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target TEXT NOT NULL,           -- JSON
  title TEXT NOT NULL,            -- JSON {lang: text}
  body TEXT NOT NULL,
  kind TEXT NOT NULL,             -- news | fb_reply | test
  sent INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
