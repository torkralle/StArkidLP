import { handlePushRegister, handlePushUnregister, handlePushSend, pushFeedbackReply } from './worker-lib/push.js';

// st.arkid.jp の静的配信の前段。http を https へ 301 し（正規 URL を 1 つに絞る）、それ以外は静的ファイルを返す
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // アプリ・サポートページからのバグ報告／要望を Discord #💬バグ要望 へ送る（アプリからも直接 POST できるよう CORS 全許可）
    if (url.pathname === '/api/feedback') return handleFeedback(request, env);
    if (url.pathname === '/api/feedback/replies') return handleFeedbackReplies(request, env);
    if (url.pathname === '/api/feedback/reply') return handleFeedbackReply(request, env);
    // プッシュ通知（worker-lib/push.js）。register は同じ IP から 1 分 30 回まで
    if (url.pathname === '/api/push/register' || url.pathname === '/api/push/unregister') {
      const ip = request.headers.get('CF-Connecting-IP') || '';
      const limited = env.PUSH_LIMITER ? !(await env.PUSH_LIMITER.limit({ key: ip })).success : overLocalLimit('push:' + ip, 30);
      if (limited) return new Response('{"ok":false,"error":"rate_limited"}', { status: 429, headers: { 'Content-Type': 'application/json' } });
      return url.pathname.endsWith('/register') ? handlePushRegister(request, env) : handlePushUnregister(request, env);
    }
    if (url.pathname === '/api/push/send') return handlePushSend(request, env);
    if (url.protocol === 'http:') {
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }
    // ルートの arkid.jp（AdSense に登録したサイト）は ads.txt だけ返し、ほかは st.arkid.jp へ 301
    // workers.dev の既定ホストは同じ内容の重複になるので、正規の st.arkid.jp へ 301
    if (url.hostname.endsWith('.workers.dev')) {
      url.hostname = 'st.arkid.jp';
      return Response.redirect(url.toString(), 301);
    }
    if (url.hostname === 'arkid.jp' || url.hostname === 'www.arkid.jp') {
      if (url.pathname === '/ads.txt') return env.ASSETS.fetch(request);
      url.hostname = 'st.arkid.jp';
      return Response.redirect(url.toString(), 301);
    }
    // Search Console の確認ファイルは .html 付きの URL のまま 200 で返す（静的配信だと /google… へ 307 になり確認に失敗しうる）
    if (/^\/google[0-9a-f]+\.html$/.test(url.pathname)) {
      url.pathname = url.pathname.slice(0, -5);
      const res = await env.ASSETS.fetch(new Request(url.toString(), request));
      return new Response(res.body, { status: res.status, headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    const res = await env.ASSETS.fetch(request);
    // 中身の薄いページ（Flutter の Web 版・サポート・規約・プライバシー・削除案内など）は検索結果に出さない。
    // 同じ型のページが大量にあるとサイト全体の評価が薄まり、トップ（社名検索）が落ちるため
    if (NOINDEX_PATH.test(url.pathname)) {
      const out = new Response(res.body, res);
      out.headers.set('X-Robots-Tag', 'noindex, follow');
      // Web 版（/apps/<slug>/app/）の HTML に自社アプリ紹介カードを差し込む（apps/_shared/house-ads.js、止めるときは HOUSE_ADS を false に）
      if (HOUSE_ADS && APP_PWA_PATH.test(url.pathname) && (out.headers.get('content-type') || '').includes('text/html')) {
        return new HTMLRewriter().on('body', {
          element(el) { el.append('<script src="/apps/_shared/house-ads.js" defer></script>', { html: true }); },
        }).transform(out);
      }
      return out;
    }
    return res;
  },
};

const HOUSE_ADS = true;
const APP_PWA_PATH = /^\/apps\/[^/]+\/app(\/|\/index\.html)?$/;

const NOINDEX_PATH = /^\/apps\/[^/]+\/app(\/|$)|\/(support|privacy|terms|delete)(\.html)?$|^\/feedback(\/|$)|^\/meishi(\.html)?$|^\/logo-preview(\.html)?$/;

const FEEDBACK_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};
const FEEDBACK_TYPES = {
  bug:     { label: '🐛 バグ報告', color: 0xef4444 },
  feature: { label: '💡 機能要望', color: 0xf59e0b },
  other:   { label: '💬 その他',   color: 0x2dd4bf },
};

function feedbackJson(body, status) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...FEEDBACK_CORS } });
}

const recentByIp = new Map();
function overLocalLimit(key, max = 5) {
  const now = Date.now();
  const hits = (recentByIp.get(key) || []).filter(t => now - t < 60000);
  hits.push(now);
  recentByIp.set(key, hits);
  if (recentByIp.size > 5000) recentByIp.clear();
  return hits.length > max;
}

// 文字列に限り、前後の空白を落として上限で切る
function clip(v, max) {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

// 予測変換を 1 回タップしただけの短文（「不能」「我」「I'm」「The most」など）は届けない。
// かな・漢字・ハングルは 1 字 3、ほかの空白以外の文字は 1 と数え、10 未満なら捨てる（アプリの feedback_sheet.dart と同じ規則）
const FEEDBACK_MIN_WEIGHT = 10;
const CJK_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff]/;
export function feedbackWeight(text) {
  let w = 0;
  for (const c of text) {
    if (!c.trim()) continue;
    w += CJK_RE.test(c) ? 3 : 1;
  }
  return w;
}

// 実ユーザー以外（ストア審査・Firebase Test Lab・開発のテスト送信）を見分けて、Discord で一目で分かるようにする。
// 送信元の回線（request.cf の ASN・組織名）が Google／Apple 自身のもの、既知の Test Lab の OS ビルド、テストの印のどれかで判定する。
// 届けること自体は止めない（誤判定でも実ユーザーの声を失わないため）。印と色を変えるだけ
const GOOGLE_ASNS = new Set([15169, 396982, 36040, 36384, 36492, 43515, 19527, 139070, 139190]);
const APPLE_ASNS = new Set([714, 6185]);
const TEST_LAB_OS_RE = /\bQKR1\.191246\.002\b/;
export const REVIEW_COLOR = 0x95a5a6;
export function classifyReviewer({ cf, os, message, body }) {
  const flag = body && (body.is_test === true || body.is_test === 1 || body.is_test === '1' || body.is_test === 'true');
  if (flag) return { tag: '🤖 [テスト端末]', reason: 'アプリから is_test が送られた' };
  if (message && message.includes('[テスト送信]')) return { tag: '🤖 [テスト送信]', reason: '本文に [テスト送信]' };
  const asn = cf && Number(cf.asn);
  const org = (cf && typeof cf.asOrganization === 'string') ? cf.asOrganization : '';
  if (GOOGLE_ASNS.has(asn) || /\bgoogle\b/i.test(org)) return { tag: '🤖 [Google審査/TestLab]', reason: `回線が Google（AS${asn || '?'} ${org}）`.trim() };
  if (APPLE_ASNS.has(asn) || /\bapple\b/i.test(org)) return { tag: '🤖 [Apple審査]', reason: `回線が Apple（AS${asn || '?'} ${org}）`.trim() };
  if (os && TEST_LAB_OS_RE.test(os)) return { tag: '🤖 [テスト端末]', reason: `既知の Test Lab の OS ビルド（${os}）` };
  return null;
}

// 匿名の返信用: アプリが作るランダムな端末 ID と、フィードバックごとの管理用 ID（FB-XXXXXX、紛らわしい 0/O/1/I は使わない）
const DEVICE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const TICKET_RE = /^FB-[2-9A-HJ-NP-Z]{6}$/;
// 送信直後の自動お礼（feedback_reply.auto=1 で登録。!unreply の delete_last は auto=0 だけを消す）
// 文面は ~/WorkSpace/fb-reply-preview/index.html の L.*.thx（"|" は文節の印なので除いた）
export const FEEDBACK_THANKS = {
  ja: { bug: '不具合を知らせてくださり、ありがとうございます！🙏\n内容を確認して、24時間以内にこのアプリの中でお返事します。\n直ったらここでお知らせします。',
    feature: 'ご要望をありがとうございます！💡\nいただいた声はすべて読んで、次の改善の参考にします。\n進み具合はこのアプリの中でお知らせします。',
    other: 'メッセージをありがとうございます！😊\nとても励みになります。\nお返事はこのアプリの中に届きます。' },
  en: { bug: 'Thank you for reporting this bug! 🙏\nWe’ll look into it and reply here in the app within 24 hours.\nWe’ll let you know here once it’s fixed.',
    feature: 'Thank you for your suggestion! 💡\nWe read every request and use it to improve the app.\nWe’ll post updates here in the app.',
    other: 'Thank you for your message! 😊\nIt really encourages us.\nAny reply will appear here in the app.' },
  es: { bug: '¡Gracias por avisarnos del error! 🙏\nLo revisaremos y te responderemos aquí en la app en menos de 24 horas.',
    feature: '¡Gracias por tu sugerencia! 💡\nLeemos todas las peticiones para mejorar la app.\nTe avisaremos aquí.',
    other: '¡Gracias por tu mensaje! 😊\nNos anima mucho.\nLas respuestas aparecerán aquí en la app.' },
  pt: { bug: 'Obrigado por relatar o erro! 🙏\nVamos verificar e responder aqui no app em até 24 horas.',
    feature: 'Obrigado pela sugestão! 💡\nLemos todos os pedidos para melhorar o app.\nAvisaremos aqui.',
    other: 'Obrigado pela mensagem! 😊\nIsso nos motiva muito.\nAs respostas aparecerão aqui no app.' },
  de: { bug: 'Danke, dass du den Fehler gemeldet hast! 🙏\nWir sehen ihn uns an und antworten innerhalb von 24 Stunden hier in der App.',
    feature: 'Danke für deinen Vorschlag! 💡\nWir lesen jeden Wunsch und nutzen ihn zur Verbesserung.\nNeuigkeiten gibt es hier in der App.',
    other: 'Danke für deine Nachricht! 😊\nDas motiviert uns sehr.\nAntworten erscheinen hier in der App.' },
  ko: { bug: '버그를 알려 주셔서 감사합니다! 🙏\n확인 후 24시간 이내에 앱 안에서 답장드릴게요.',
    feature: '의견 주셔서 감사합니다! 💡\n모든 요청을 읽고 개선에 반영할게요.\n진행 상황은 앱 안에서 알려 드릴게요.',
    other: '메시지 감사합니다! 😊\n큰 힘이 돼요.\n답장은 앱 안에 도착해요.' },
  zh: { bug: '感謝你回報問題！🙏\n我們會確認內容，並在 24 小時內於 App 內回覆你。',
    feature: '感謝你的建議！💡\n每一則意見我們都會閱讀並用於改進。\n進度會在 App 內通知你。',
    other: '感謝你的訊息！😊\n這對我們是很大的鼓勵。\n回覆會顯示在 App 內。' },
};
export function thanksText(type, lang) {
  const l = String(lang || '').slice(0, 2).toLowerCase();
  const t = FEEDBACK_THANKS[l] || FEEDBACK_THANKS.en;
  return t[type] || t.other;
}

function newTicket() {
  const abc = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const b = crypto.getRandomValues(new Uint8Array(6));
  return 'FB-' + Array.from(b, x => abc[x & 31]).join('');
}

async function handleFeedback(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...FEEDBACK_CORS, 'X-Feedback-Ready': env.FEEDBACK_WEBHOOK_URL ? '1' : '0' } });
  if (request.method !== 'POST') return feedbackJson({ ok: false, error: 'method_not_allowed' }, 405);

  let body;
  try {
    body = await request.json();
  } catch {
    return feedbackJson({ ok: false, error: 'invalid_json' }, 400);
  }
  // ハニーポット（人には見えない website 欄）が埋まっていたらボットとみなし、成功を装って捨てる
  if (clip(body.website, 200)) return feedbackJson({ ok: true }, 200);

  const message = clip(body.message, 3000);
  if (!message) return feedbackJson({ ok: false, error: 'message_required' }, 400);
  // 古いアプリには下限が無いので、エラーにせず成功を装って捨てる（審査中のビルドでエラー表示を出さないため）
  if (feedbackWeight(message) < FEEDBACK_MIN_WEIGHT) {
    console.log('feedback dropped (too short)', clip(body.app, 60), JSON.stringify(message));
    return feedbackJson({ ok: true, dropped: 'too_short' }, 200);
  }
  const email = clip(body.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return feedbackJson({ ok: false, error: 'invalid_email' }, 400);
  // Google Play 審査の自動テスト（test@example.com）は成功を装って捨て、#💬バグ要望 へは送らない
  if (email.toLowerCase() === 'test@example.com') return feedbackJson({ ok: true }, 200);

  // 同じ IP から 1 分に 5 件まで（st.arkid.jp を配る Pages には Rate Limit の束縛が無いので、そのときは isolate 内の数え上げで代える）
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (env.FEEDBACK_LIMITER) {
    const { success } = await env.FEEDBACK_LIMITER.limit({ key: ip });
    if (!success) return feedbackJson({ ok: false, error: 'rate_limited' }, 429);
  } else if (overLocalLimit(ip)) {
    return feedbackJson({ ok: false, error: 'rate_limited' }, 429);
  }
  if (!env.FEEDBACK_WEBHOOK_URL) return feedbackJson({ ok: false, error: 'not_configured' }, 500);

  const type = FEEDBACK_TYPES[body.type] ? body.type : 'other';
  const app = clip(body.app, 60) || 'unknown';
  const appName = clip(body.appName, 80);
  const platform = clip(body.platform, 40);
  const appVersion = clip(body.appVersion, 40);
  const os = clip(body.os, 120);
  const pageUrl = clip(body.url, 300);
  const screen = clip(body.screen, 40);
  const ua = clip(body.ua, 300) || clip(request.headers.get('User-Agent'), 300);
  const lang = clip(body.lang, 20);
  const country = request.cf && request.cf.country ? request.cf.country : '';
  const reviewer = classifyReviewer({ cf: request.cf, os, message, body });
  const deviceId = DEVICE_ID_RE.test(clip(body.device_id, 64)) ? clip(body.device_id, 64) : '';

  // D1 に控える（返信の受け取りに使う）。D1 が使えなくても Discord への通知は続ける
  let ticket = '';
  if (env.FEEDBACK_DB) {
    for (let i = 0; i < 3 && !ticket; i++) {
      const t = newTicket();
      try {
        await env.FEEDBACK_DB.prepare('INSERT INTO feedback (id, device_id, app, type, message, lang, platform, app_version, has_email, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(t, deviceId || null, app, type, message, lang, platform, appVersion, email ? 1 : 0, Date.now()).run();
        ticket = t;
      } catch (e) {
        console.log('feedback db insert error', String(e).slice(0, 300));
      }
    }
  }

  const fields = [
    { name: 'アプリ', value: appName ? `${appName}（${app}）` : app, inline: true },
    { name: '種別', value: FEEDBACK_TYPES[type].label, inline: true },
    { name: '返信先', value: email || '（なし）', inline: true },
    { name: '内容', value: message.slice(0, 1024), inline: false },
  ];
  // 返信を受け取れる版（device_id あり）だけに自動お礼を付ける。旧版は受け取れないので付けない
  const autoThanks = ticket && deviceId ? thanksText(type, lang) : '';
  if (ticket) fields.push({ name: 'ID', value: `${ticket}${deviceId ? '（アプリ内に返信できます）' : '（旧版アプリ・アプリ内返信不可）'}`, inline: false });
  const env1 = [
    platform && `送信元: ${platform}`,
    appVersion && `バージョン: ${appVersion}`,
    os && `OS: ${os}`,
    screen && `画面: ${screen}`,
    lang && `言語: ${lang}`,
    country && `国: ${country}`,
    request.cf && request.cf.asn && `回線: AS${request.cf.asn}${request.cf.asOrganization ? ' ' + clip(request.cf.asOrganization, 80) : ''}`,
    pageUrl && `URL: ${pageUrl}`,
    ua && `UA: ${ua}`,
  ].filter(Boolean).join('\n');
  if (env1) fields.push({ name: '環境', value: env1.slice(0, 1024), inline: false });
  if (autoThanks) fields.push({ name: '自動お礼', value: '送信済み（!unreply では消えません）', inline: false });
  if (reviewer) fields.push({ name: '判定', value: `${reviewer.tag} 実ユーザーではない見込み — ${reviewer.reason}`.slice(0, 1024), inline: false });

  const payload = {
    username: 'St.Arkid フィードバック',
    embeds: [{
      title: `${reviewer ? reviewer.tag + ' ' : ''}${FEEDBACK_TYPES[type].label}が届きました — ${appName || app}`,
      description: message.length > 1024 ? message.slice(0, 4000) : undefined,
      color: reviewer ? REVIEW_COLOR : FEEDBACK_TYPES[type].color,
      fields,
      footer: { text: email ? '⏰ 24時間以内に返信・1週間以内に修正' : ticket && deviceId ? '⏰ 1週間以内に修正（アプリへの返信: この投稿のスレッドか返信で「!reply 本文」）' : '⏰ 1週間以内に修正（返信先なし）' },
      timestamp: new Date().toISOString(),
    }],
    allowed_mentions: { parse: [] },
  };
  // wait=true で投稿の ID を受け取り、Discord での返信（スレッド・Reply）とフィードバックを結び付ける
  const hook = new URL(env.FEEDBACK_WEBHOOK_URL);
  hook.searchParams.set('wait', 'true');
  const res = await fetch(hook.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    console.log('feedback discord error', res.status, (await res.text()).slice(0, 500));
    return feedbackJson({ ok: false, error: 'notify_failed', status: res.status }, 502);
  }
  if (ticket) {
    try {
      const posted = await res.json();
      if (posted && posted.id) await env.FEEDBACK_DB.prepare('UPDATE feedback SET discord_message_id = ? WHERE id = ?').bind(String(posted.id), ticket).run();
    } catch (e) {
      console.log('feedback db update error', String(e).slice(0, 300));
    }
  }
  if (autoThanks) {
    try {
      await env.FEEDBACK_DB.prepare('INSERT INTO feedback_reply (feedback_id, body, created_at, auto) VALUES (?, ?, ?, 1)')
        .bind(ticket, autoThanks, Date.now()).run();
    } catch (e) {
      console.log('feedback auto thanks error', String(e).slice(0, 300));
    }
  }
  return feedbackJson(ticket ? { ok: true, ticket } : { ok: true }, 200);
}

// アプリが返信を取りに来る: GET /api/feedback/replies?device_id=...&app=<slug 任意>&v=<2 任意>
// 返信が付いたフィードバックだけを新しい順に返す（既読はアプリ側で reply の id を覚えて判定）
async function handleFeedbackReplies(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: FEEDBACK_CORS });
  if (request.method !== 'GET') return feedbackJson({ ok: false, error: 'method_not_allowed' }, 405);
  const url = new URL(request.url);
  const deviceId = url.searchParams.get('device_id') || '';
  if (!DEVICE_ID_RE.test(deviceId)) return feedbackJson({ ok: false, error: 'invalid_device_id' }, 400);
  const app = clip(url.searchParams.get('app'), 60);
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (overLocalLimit('r:' + ip, 30)) return feedbackJson({ ok: false, error: 'rate_limited' }, 429);
  if (!env.FEEDBACK_DB) return feedbackJson({ ok: true, items: [] }, 200);

  // v=2: 返信がまだの送信も replies: [] で返す（チャット風画面の「受付済み・確認中」用）。v なしは従来どおり返信付きだけ
  const v2 = url.searchParams.get('v') === '2';
  const q = 'SELECT f.id AS ticket, f.app, f.type, substr(f.message, 1, ' + (v2 ? 1000 : 300) + ') AS message, f.created_at, r.id AS reply_id, r.body, r.created_at AS reply_at, r.auto'
    + ' FROM feedback f ' + (v2 ? 'LEFT ' : '') + 'JOIN feedback_reply r ON r.feedback_id = f.id WHERE f.device_id = ?' + (app ? ' AND f.app = ?' : '')
    + (v2 ? ' ORDER BY f.created_at DESC, r.id DESC LIMIT 200' : ' ORDER BY r.id DESC LIMIT 50');
  const stmt = env.FEEDBACK_DB.prepare(q);
  const { results } = await (app ? stmt.bind(deviceId, app) : stmt.bind(deviceId)).all();
  const byTicket = new Map();
  let latest = 0;
  for (const row of results) {
    if (!byTicket.has(row.ticket)) byTicket.set(row.ticket, { ticket: row.ticket, app: row.app, type: row.type, message: row.message, created_at: row.created_at, replies: [] });
    if (row.reply_id == null) continue;
    byTicket.get(row.ticket).replies.unshift({ id: row.reply_id, body: row.body, created_at: row.reply_at, auto: !!row.auto });
    if (row.reply_id > latest) latest = row.reply_id;
  }
  const items = [...byTicket.values()];
  // status: 開発者（auto=0）の返信があれば replied、自動お礼だけ・返信なしは pending（受付済み・確認中）
  if (v2) for (const it of items) it.status = it.replies.some(r => !r.auto) ? 'replied' : 'pending';
  return new Response(JSON.stringify({ ok: true, latest_reply_id: latest, items }), {
    status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...FEEDBACK_CORS },
  });
}

// 開発者の返信を登録する（Mac mini の discord-claude が #💬バグ要望 の「!reply 本文」から呼ぶ）
// POST /api/feedback/reply  Authorization: Bearer <FEEDBACK_ADMIN_TOKEN>
// JSON: { ticket | discord_message_id, body, reply_message_id?, action?: 'add'(既定) | 'delete_last' }
async function handleFeedbackReply(request, env) {
  if (request.method !== 'POST') return feedbackJson({ ok: false, error: 'method_not_allowed' }, 405);
  const token = env.FEEDBACK_ADMIN_TOKEN || '';
  const auth = request.headers.get('Authorization') || '';
  if (token.length < 32 || auth !== `Bearer ${token}`) return feedbackJson({ ok: false, error: 'unauthorized' }, 401);
  if (!env.FEEDBACK_DB) return feedbackJson({ ok: false, error: 'not_configured' }, 500);
  let body;
  try {
    body = await request.json();
  } catch {
    return feedbackJson({ ok: false, error: 'invalid_json' }, 400);
  }
  const ticket = clip(body.ticket, 20).toUpperCase();
  const msgId = clip(body.discord_message_id, 30);
  let fb = null;
  if (TICKET_RE.test(ticket)) fb = await env.FEEDBACK_DB.prepare('SELECT id, device_id, has_email, app, lang FROM feedback WHERE id = ?').bind(ticket).first();
  if (!fb && /^\d{5,25}$/.test(msgId)) fb = await env.FEEDBACK_DB.prepare('SELECT id, device_id, has_email, app, lang FROM feedback WHERE discord_message_id = ?').bind(msgId).first();
  if (!fb) return feedbackJson({ ok: false, error: 'not_found' }, 404);
  const info = { ticket: fb.id, app: fb.app, deliverable: !!fb.device_id, has_email: !!fb.has_email };

  if (body.action === 'delete_last') {
    const last = await env.FEEDBACK_DB.prepare('SELECT id, body FROM feedback_reply WHERE feedback_id = ? AND auto = 0 ORDER BY id DESC LIMIT 1').bind(fb.id).first();
    if (!last) return feedbackJson({ ok: false, error: 'no_reply', ...info }, 404);
    await env.FEEDBACK_DB.prepare('DELETE FROM feedback_reply WHERE id = ?').bind(last.id).run();
    return feedbackJson({ ok: true, deleted: last.id, deleted_body: last.body.slice(0, 200), ...info }, 200);
  }
  const text = clip(body.body, 2000);
  if (!text) return feedbackJson({ ok: false, error: 'body_required' }, 400);
  const r = await env.FEEDBACK_DB.prepare('INSERT INTO feedback_reply (feedback_id, body, discord_message_id, created_at) VALUES (?, ?, ?, ?)')
    .bind(fb.id, text, clip(body.reply_message_id, 30) || null, Date.now()).run();
  // 返信をプッシュでも知らせる（通知 OFF・旧版は false。discord-claude は 🔔／🔕 を出し分ける）
  const pushed = await pushFeedbackReply(env, fb, text);
  return feedbackJson({ ok: true, reply_id: r.meta.last_row_id, pushed, ...info }, 200);
}
