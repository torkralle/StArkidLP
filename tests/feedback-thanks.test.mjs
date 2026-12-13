// node --test tests/ で実行。D1 は node:sqlite で代用し、Discord への fetch はモック（本番チャンネルへは送らない）
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { thanksText } from '../site-worker.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  for (const f of ['0001_init.sql', '0002_reply_auto.sql']) db.exec(readFileSync(new URL('../migrations-feedback/' + f, import.meta.url), 'utf8'));
  const prep = (q, args = []) => ({
    bind: (...a) => prep(q, a),
    run: async () => { const r = db.prepare(q).run(...args); return { meta: { last_row_id: Number(r.lastInsertRowid) } }; },
    first: async () => db.prepare(q).get(...args) ?? null,
    all: async () => ({ results: db.prepare(q).all(...args) }),
  });
  return { prepare: q => prep(q), raw: db };
}
const DEV = 'dev_abcdefghijklmnop';
let embeds = [];
globalThis.fetch = async (url, init) => { embeds.push(JSON.parse(init.body).embeds[0]); return new Response('{"id":"123456789"}', { status: 200 }); };
const env = { FEEDBACK_WEBHOOK_URL: 'https://discord.invalid/hook', FEEDBACK_DB: d1(), FEEDBACK_ADMIN_TOKEN: 'x'.repeat(40) };
const ip = () => ({ 'CF-Connecting-IP': String(Math.random()) });
const post = (body) => worker.fetch(new Request('https://st.arkid.jp/api/feedback', { method: 'POST', body: JSON.stringify(body), headers: ip() }), env).then(r => r.json());
const replies = (q) => worker.fetch(new Request('https://st.arkid.jp/api/feedback/replies?device_id=' + DEV + q, { headers: ip() }), env).then(r => r.json());
const admin = (body) => worker.fetch(new Request('https://st.arkid.jp/api/feedback/reply', { method: 'POST', body: JSON.stringify(body), headers: { Authorization: 'Bearer ' + env.FEEDBACK_ADMIN_TOKEN } }), env).then(r => r.json());

test('言語・種別ごとのお礼文（未知の言語は英語、未知の種別は other）', () => {
  assert.match(thanksText('bug', 'ja-JP'), /^不具合を知らせて/);
  assert.match(thanksText('feature', 'zh-Hant'), /^感謝你的建議/);
  assert.match(thanksText('other', 'fr'), /^Thank you for your message/);
  assert.match(thanksText('x', 'ko'), /^메시지 감사합니다/);
  for (const l of ['ja', 'en', 'es', 'pt', 'de', 'ko', 'zh']) for (const t of ['bug', 'feature', 'other']) assert.ok(!thanksText(t, l).includes('|'));
});

test('device_id ありの送信に自動お礼、旧版（device_id なし）には付けない', async () => {
  const a = await post({ app: 'demo', type: 'bug', message: 'ボタンを押しても反応しません', lang: 'ja', device_id: DEV });
  assert.ok(a.ticket);
  assert.equal(embeds.at(-1).fields.find(f => f.name === '自動お礼').value.startsWith('送信済み'), true);
  const b = await post({ app: 'demo', type: 'feature', message: 'ダークモードがほしいです、お願いします', lang: 'en' });
  assert.ok(b.ticket);
  assert.equal(embeds.at(-1).fields.find(f => f.name === '自動お礼'), undefined);
  const rows = env.FEEDBACK_DB.raw.prepare('SELECT feedback_id, auto FROM feedback_reply').all();
  assert.deepEqual(rows.map(r => [r.feedback_id, r.auto]), [[a.ticket, 1]]);
});

test('replies: 従来版は返信付きだけ・auto 印つき、v=2 は返信なしも pending で返す', async () => {
  const c = await post({ app: 'demo', type: 'other', message: 'いつも使っています、とても便利です', lang: 'ja', device_id: DEV });
  env.FEEDBACK_DB.raw.prepare('DELETE FROM feedback_reply WHERE feedback_id = ?').run(c.ticket); // 自動お礼が無い送信（返信待ち）を作る
  const v1 = await replies('&app=demo');
  assert.equal(v1.items.length, 1);
  assert.equal(v1.items[0].replies[0].auto, true);
  assert.equal(v1.items[0].status, undefined);
  assert.ok(v1.latest_reply_id > 0);
  const v2 = await replies('&app=demo&v=2');
  assert.equal(v2.items.length, 2);
  assert.equal(v2.items[0].ticket, c.ticket);
  assert.deepEqual(v2.items[0].replies, []);
  assert.ok(v2.items.every(i => i.status === 'pending'));
  assert.equal(v2.latest_reply_id, v1.latest_reply_id);
});

test('!reply で replied、!unreply は開発者の返信だけ消して自動お礼は残す', async () => {
  const t = env.FEEDBACK_DB.raw.prepare('SELECT feedback_id FROM feedback_reply WHERE auto = 1').get().feedback_id;
  const none = await admin({ ticket: t, action: 'delete_last' });
  assert.equal(none.error, 'no_reply');
  assert.ok((await admin({ ticket: t, body: '修正版を出しました' })).reply_id);
  let v2 = await replies('&v=2');
  const it = v2.items.find(i => i.ticket === t);
  assert.equal(it.status, 'replied');
  assert.deepEqual(it.replies.map(r => r.auto), [true, false]);
  assert.equal((await admin({ ticket: t, action: 'delete_last' })).deleted_body, '修正版を出しました');
  v2 = await replies('&v=2');
  assert.equal(v2.items.find(i => i.ticket === t).status, 'pending');
  assert.equal(v2.items.find(i => i.ticket === t).replies.length, 1);
});
