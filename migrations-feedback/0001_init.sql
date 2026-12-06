-- フィードバックと開発者からの返信（site-worker.js の handleFeedback / handleFeedbackReply）
CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,                -- 管理用 ID（例 FB-7K3QX2）。Discord の埋め込みにも出す
  device_id TEXT,                     -- アプリが作るランダム ID（返信の受け取りに使う）。旧版アプリは NULL
  app TEXT NOT NULL,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  lang TEXT,
  platform TEXT,
  app_version TEXT,
  has_email INTEGER NOT NULL DEFAULT 0,
  discord_message_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_device ON feedback(device_id);
CREATE INDEX IF NOT EXISTS feedback_discord ON feedback(discord_message_id);
CREATE TABLE IF NOT EXISTS feedback_reply (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  feedback_id TEXT NOT NULL REFERENCES feedback(id),
  body TEXT NOT NULL,
  discord_message_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_reply_fb ON feedback_reply(feedback_id);
