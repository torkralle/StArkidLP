// node --test tests/ で実行。Discord へは送らず fetch をモックして、審査・テスト端末の印を確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { classifyReviewer, REVIEW_COLOR } from '../site-worker.js';

async function send(body, cf) {
  let sent;
  globalThis.fetch = async (url, init) => { sent = JSON.parse(init.body); return new Response('{"id":"1"}', { status: 200 }); };
  const req = new Request('https://st.arkid.jp/api/feedback', { method: 'POST', body: JSON.stringify(body), headers: { 'CF-Connecting-IP': String(Math.random()) } });
  Object.defineProperty(req, 'cf', { value: cf });
  const res = await worker.fetch(req, { FEEDBACK_WEBHOOK_URL: 'https://discord.invalid/hook' });
  assert.equal(res.status, 200);
  return sent.embeds[0];
}
const base = { app: 'demo', type: 'bug', message: 'ボタンを押しても反応しません' };

test('Google の回線は Google審査/TestLab', async () => {
  const e = await send({ ...base, os: 'android Android 11 (SDK 30)', screen: '434x652' }, { asn: 15169, asOrganization: 'Google LLC', country: 'US' });
  assert.match(e.title, /^🤖 \[Google審査\/TestLab\]/);
  assert.equal(e.color, REVIEW_COLOR);
  assert.match(e.fields.find(f => f.name === '判定').value, /AS15169/);
});
test('Apple の回線は Apple審査', async () => {
  const e = await send({ ...base, os: 'ios Version 27.2.1 (Build 24B156)' }, { asn: 714, asOrganization: 'Apple Inc.', country: 'US' });
  assert.match(e.title, /^🤖 \[Apple審査\]/);
});
test('既知の Test Lab ビルドは家庭回線でもテスト端末', () => {
  assert.equal(classifyReviewer({ cf: { asn: 7922, asOrganization: 'Comcast' }, os: 'android QKR1.191246.002' }).tag, '🤖 [テスト端末]');
});
test('is_test とテスト送信の印', () => {
  assert.ok(classifyReviewer({ cf: {}, body: { is_test: true } }));
  assert.ok(classifyReviewer({ cf: {}, message: '[テスト送信] 確認' }));
});
test('実ユーザー（国内キャリア）は印なし・元の色', async () => {
  const e = await send({ ...base, os: 'android Android 14 (SDK 34)' }, { asn: 2516, asOrganization: 'KDDI CORPORATION', country: 'JP' });
  assert.doesNotMatch(e.title, /🤖/);
  assert.equal(e.color, 0xef4444);
  assert.equal(e.fields.find(f => f.name === '判定'), undefined);
  assert.equal(classifyReviewer({ cf: { asn: 16509, asOrganization: 'Amazon.com' }, os: 'ios 18.1' }), null);
});
