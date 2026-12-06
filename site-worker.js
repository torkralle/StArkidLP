// st.arkid.jp の静的配信の前段。http を https へ 301 し（正規 URL を 1 つに絞る）、それ以外は静的ファイルを返す
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // アプリ・サポートページからのバグ報告／要望を Discord #💬バグ要望 へ送る（アプリからも直接 POST できるよう CORS 全許可）
    if (url.pathname === '/api/feedback') return handleFeedback(request, env);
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
    return env.ASSETS.fetch(request);
  },
};

const FEEDBACK_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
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
function overLocalLimit(ip) {
  const now = Date.now();
  const hits = (recentByIp.get(ip) || []).filter(t => now - t < 60000);
  hits.push(now);
  recentByIp.set(ip, hits);
  if (recentByIp.size > 5000) recentByIp.clear();
  return hits.length > 5;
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
  const isTest = message.includes('[テスト送信]');

  const fields = [
    { name: 'アプリ', value: appName ? `${appName}（${app}）` : app, inline: true },
    { name: '種別', value: FEEDBACK_TYPES[type].label, inline: true },
    { name: '返信先', value: email || '（なし）', inline: true },
    { name: '内容', value: message.slice(0, 1024), inline: false },
  ];
  const env1 = [
    platform && `送信元: ${platform}`,
    appVersion && `バージョン: ${appVersion}`,
    os && `OS: ${os}`,
    screen && `画面: ${screen}`,
    lang && `言語: ${lang}`,
    country && `国: ${country}`,
    pageUrl && `URL: ${pageUrl}`,
    ua && `UA: ${ua}`,
  ].filter(Boolean).join('\n');
  if (env1) fields.push({ name: '環境', value: env1.slice(0, 1024), inline: false });

  const payload = {
    username: 'St.Arkid フィードバック',
    embeds: [{
      title: `${isTest ? '[テスト送信] ' : ''}${FEEDBACK_TYPES[type].label}が届きました — ${appName || app}`,
      description: message.length > 1024 ? message.slice(0, 4000) : undefined,
      color: FEEDBACK_TYPES[type].color,
      fields,
      footer: { text: email ? '⏰ 24時間以内に返信・1週間以内に修正' : '⏰ 1週間以内に修正（返信先なし）' },
      timestamp: new Date().toISOString(),
    }],
    allowed_mentions: { parse: [] },
  };
  const res = await fetch(env.FEEDBACK_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    console.log('feedback discord error', res.status, (await res.text()).slice(0, 500));
    return feedbackJson({ ok: false, error: 'notify_failed', status: res.status }, 502);
  }
  return feedbackJson({ ok: true }, 200);
}
