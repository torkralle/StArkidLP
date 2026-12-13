-- 送信直後の自動お礼（site-worker.js の FEEDBACK_THANKS）を見分ける。!unreply（delete_last）は auto=0 だけを消す
ALTER TABLE feedback_reply ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;
