// node --test tests/ で実行。D1 は node:sqlite、Google の token と FCM への fetch はモック（本物の通知は送らない）
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../site-worker.js';
import APPS from '../worker-lib/push-apps.json' with { type: 'json' };

function d1() {
  const db = new DatabaseSync(':memory:');
  for (const f of ['0001_init.sql', '0002_reply_auto.sql', '0003_push.sql']) db.exec(readFileSync(new URL('../migrations-feedback/' + f, import.meta.url), 'utf8'));
  const prep = (q, args = []) => ({
    bind: (...a) => prep(q, a),
    run: async () => { const r = db.prepare(q).run(...args); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: Number(r.changes) } }; },
    first: async () => db.prepare(q).get(...args) ?? null,
    all: async () => ({ results: db.prepare(q).all(...args) }),
  });
  return { prepare: q => prep(q), raw: db };
}

const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).toString('base64')}\n-----END PRIVATE KEY-----\n`;
const env = {
  FEEDBACK_DB: d1(), FEEDBACK_ADMIN_TOKEN: 'a'.repeat(40), PUSH_ADMIN_TOKEN: 'p'.repeat(40),
  FCM_SA_JSON: JSON.stringify({ client_email: 'fcm-sender@starkid-push-1.iam.gserviceaccount.com', private_key: pem }),
};
let fcm = [];
let fcmStatus = 200;
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith('https://oauth2.googleapis.com/')) return new Response('{"access_token":"ya29.test","expires_in":3600}');
  if (String(url).startsWith('https://fcm.googleapis.com/')) { fcm.push({ url: String(url), body: JSON.parse(init.body) }); return new Response(fcmStatus === 200 ? '{}' : '{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}', { status: fcmStatus }); }
  return new Response('{"id":"123456789"}');
};
const call = (path, body, headers = {}) => worker.fetch(new Request('https://st.arkid.jp' + path, { method: 'POST', body: JSON.stringify(body), headers: { 'CF-Connecting-IP': String(Math.random()), ...headers } }), env).then(async r => ({ status: r.status, ...(await r.json()) }));
const DEV = 'dev_push_abcdefghijk';
const APP = Object.keys(APPS).find(k => APPS[k].project && !APPS[k].kids);
const KIDS = Object.keys(APPS).find(k => APPS[k].kids);

test('apps.json: キッズ以外はすべて starkid-push-1..5 に割り振り済み、1 プロジェクト 30 個まで', () => {
  const count = {};
  for (const [k, a] of Object.entries(APPS)) {
    if (a.kids) { assert.equal(a.project, null, k); continue; }
    assert.match(a.project, /^starkid-push-[1-5]$/, k);
    count[a.project] = (count[a.project] || 0) + 1 + (a.android ? 1 : 0);
  }
  for (const n of Object.values(count)) assert.ok(n <= 30);
});

test('register: 正しい内容は保存、同じ内容は書かない、キッズ・不正は 400', async () => {
  const body = { device_id: DEV, app: APP, platform: 'ios', token: 'tok_1', lang: 'ja-JP', news: false, app_version: '1.2.0' };
  const a = await call('/api/push/register', body);
  assert.equal(a.ok, true);
  assert.equal(a.project, APPS[APP].project);
  assert.equal((await call('/api/push/register', body)).unchanged, true);
  const row = env.FEEDBACK_DB.raw.prepare('SELECT * FROM push_token WHERE device_id = ?').get(DEV);
  assert.equal(row.lang, 'ja');
  assert.equal(row.reply, 1);
  assert.equal(row.news, 0);
  assert.equal((await call('/api/push/register', { ...body, app: KIDS })).error, 'push_disabled');
  assert.equal((await call('/api/push/register', { ...body, app: 'no-such-app' })).status, 400);
  assert.equal((await call('/api/push/register', { ...body, device_id: 'short' })).status, 400);
  assert.equal((await call('/api/push/register', { ...body, platform: 'web' })).status, 400);
});

test('send: 認証なしは 401、既定は dry_run（FCM へ送らない）', async () => {
  const msg = { target: { kind: 'all' }, title: { ja: 'お知らせ', en: 'News' }, body: { ja: '本文', en: 'Body' } };
  assert.equal((await call('/api/push/send', msg)).status, 401);
  fcm = [];
  const r = await call('/api/push/send', msg, { Authorization: 'Bearer ' + env.PUSH_ADMIN_TOKEN });
  assert.equal(r.dry_run, true);
  assert.equal(r.sends, 5 * 3); // 5 プロジェクト × (news_ja・news_en・news_other)
  assert.equal(fcm.length, 0);
  const d = await call('/api/push/send', { ...msg, target: { kind: 'device', device_id: DEV } }, { Authorization: 'Bearer ' + env.PUSH_ADMIN_TOKEN });
  assert.equal(d.sends, 1);
  assert.match(d.plan[0].token, /…$/);
});

test('FB 返信: 通知 ON の端末へ自動プッシュし pushed=true、トークン失効なら削除して pushed=false', async () => {
  env.FEEDBACK_DB.raw.prepare("INSERT INTO feedback (id, app, type, message, lang, device_id, has_email, created_at) VALUES ('FB-ABCDEF', ?, 'bug', 'テスト', 'ja', ?, 0, ?)").run(APP, DEV, Date.now());
  fcm = [];
  const r = await call('/api/feedback/reply', { ticket: 'FB-ABCDEF', body: '直しました。次の版で届きます。' }, { Authorization: 'Bearer ' + env.FEEDBACK_ADMIN_TOKEN });
  assert.equal(r.ok, true);
  assert.equal(r.pushed, true);
  assert.equal(fcm.length, 1);
  assert.match(fcm[0].url, new RegExp(`/projects/${APPS[APP].project}/messages:send$`));
  assert.equal(fcm[0].body.message.token, 'tok_1');
  assert.equal(fcm[0].body.message.notification.title, '開発者から返信が届きました');
  assert.equal(fcm[0].body.message.data.type, 'fb_reply');
  assert.equal(fcm[0].body.message.apns.payload.aps.badge, 1);
  fcmStatus = 404;
  const r2 = await call('/api/feedback/reply', { ticket: 'FB-ABCDEF', body: 'もう一度' }, { Authorization: 'Bearer ' + env.FEEDBACK_ADMIN_TOKEN });
  assert.equal(r2.pushed, false);
  assert.equal(env.FEEDBACK_DB.raw.prepare('SELECT COUNT(*) AS n FROM push_token').get().n, 0);
  fcmStatus = 200;
});
