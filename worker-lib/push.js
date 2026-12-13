// プッシュ通知（FCM HTTP v1）。設計は ~/WorkSpace/starkid-push/PLAN.md の 2 章
// ルート: POST /api/push/register・/api/push/unregister（アプリから、認証なし）、POST /api/push/send（Bearer PUSH_ADMIN_TOKEN）
// secret: FCM_SA_JSON（fcm-sender@starkid-push-1、5 プロジェクトに FCM 管理者で付与済み）、PUSH_ADMIN_TOKEN
// push-apps.json: { "<slug>": { "project": "starkid-push-N" | null, "kids": bool, "aliases": [...] } }（starkid-push/firebase/register.py が作る）
import APPS_RAW from './push-apps.json' with { type: 'json' };

export const LANGS = ['ja', 'en', 'es', 'pt', 'de', 'ko', 'zh'];
const APPS = {};
for (const [slug, a] of Object.entries(APPS_RAW)) {
  APPS[slug] = { ...a, slug };
  for (const al of a.aliases || []) APPS[al] = { ...a, slug };
}
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const DEVICE_RE = /^[A-Za-z0-9_-]{16,64}$/;
const normLang = (l) => { const s = clip(l, 20).toLowerCase().split(/[-_]/)[0]; return LANGS.includes(s) ? s : 'other'; };

export function pushApp(slug) { return APPS[slug] || null; }

export async function handlePushRegister(request, env) {
  if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
  if (!env.FEEDBACK_DB) return json({ ok: false, error: 'not_configured' }, 500);
  let b;
  try { b = await request.json(); } catch { return json({ ok: false, error: 'invalid_json' }, 400); }
  const device = clip(b.device_id, 64), token = clip(b.token, 4096);
  const platform = b.platform === 'ios' ? 'ios' : b.platform === 'android' ? 'android' : '';
  const meta = pushApp(clip(b.app, 60));
  if (!DEVICE_RE.test(device) || !meta || !token || !platform) return json({ ok: false, error: 'bad_request' }, 400);
  // 子ども向けアプリはプッシュを入れない（1.3・5.1.4）。古いビルドが送ってきても保存しない
  if (meta.kids || !meta.project) return json({ ok: false, error: 'push_disabled' }, 400);
  const row = [device, meta.slug, platform, token, meta.project, normLang(b.lang), b.reply === false ? 0 : 1, b.news === true ? 1 : 0, clip(b.app_version, 20)];
  // 内容が変わっていなければ書かない（起動のたびに呼ばれても D1 の書き込みを増やさない）
  const cur = await env.FEEDBACK_DB.prepare('SELECT platform, token, project, lang, reply, news, app_version FROM push_token WHERE device_id = ? AND app = ?').bind(device, meta.slug).first();
  if (cur && [cur.platform, cur.token, cur.project, cur.lang, cur.reply, cur.news, cur.app_version || ''].join('\u0000') === row.slice(2).join('\u0000')) return json({ ok: true, project: meta.project, unchanged: true });
  await env.FEEDBACK_DB.prepare(
    `INSERT INTO push_token (device_id, app, platform, token, project, lang, reply, news, app_version, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
     ON CONFLICT(device_id, app) DO UPDATE SET platform=?3, token=?4, project=?5, lang=?6, reply=?7, news=?8, app_version=?9, updated_at=?10`
  ).bind(...row, Date.now()).run();
  return json({ ok: true, project: meta.project });
}

export async function handlePushUnregister(request, env) {
  if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
  if (!env.FEEDBACK_DB) return json({ ok: false, error: 'not_configured' }, 500);
  let b;
  try { b = await request.json(); } catch { return json({ ok: false, error: 'invalid_json' }, 400); }
  const device = clip(b.device_id, 64), meta = pushApp(clip(b.app, 60));
  if (!DEVICE_RE.test(device) || !meta) return json({ ok: false, error: 'bad_request' }, 400);
  await env.FEEDBACK_DB.prepare('DELETE FROM push_token WHERE device_id = ? AND app = ?').bind(device, meta.slug).run();
  return json({ ok: true });
}

// --- FCM HTTP v1 ---
let cachedToken = null; // { token, exp }
const b64url = (s) => btoa(s).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

async function googleAccessToken(env) {
  if (cachedToken && cachedToken.exp > Date.now() + 60_000) return cachedToken.token;
  const sa = JSON.parse(env.FCM_SA_JSON);
  const now = Math.floor(Date.now() / 1000);
  const enc = (o) => b64url(JSON.stringify(o));
  const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${unsigned}.${b64url(String.fromCharCode(...sig))}`,
  });
  const t = await r.json();
  if (!t.access_token) throw new Error(`google_token: ${JSON.stringify(t).slice(0, 200)}`);
  cachedToken = { token: t.access_token, exp: Date.now() + t.expires_in * 1000 };
  return cachedToken.token;
}

/** m: { token | topic, title, body, data, badge, validateOnly } → { ok, unregistered, error } */
export async function fcmSend(env, project, m) {
  const access = await googleAccessToken(env);
  const target = m.token ? { token: m.token } : { topic: m.topic };
  const message = {
    ...target,
    notification: { title: m.title.replace(/\n/g, ' '), body: m.body.replace(/\n/g, ' ') },
    data: Object.fromEntries(Object.entries(m.data || {}).map(([k, v]) => [k, String(v)])),
    android: { priority: 'HIGH', notification: { channel_id: m.data?.type === 'fb_reply' ? 'st_reply' : 'st_news' } },
    apns: { payload: { aps: { sound: 'default', ...(m.badge != null ? { badge: m.badge } : {}) } } },
  };
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, ...(m.validateOnly ? { validate_only: true } : {}) }),
  });
  if (r.ok) return { ok: true };
  const e = await r.text();
  return { ok: false, unregistered: r.status === 404 || e.includes('UNREGISTERED'), error: e.slice(0, 200) };
}

const projects = () => [...new Set(Object.values(APPS_RAW).map((a) => a.project).filter(Boolean))];
const pick = (dict, lang) => dict[lang] || dict.en || dict.ja;

// POST /api/push/send
// { target: {kind:'all'|'lang'|'app'|'device'|'ticket', app?, lang?, device_id?, ticket?}, title:{ja,en..}, body:{..}, data?, dry_run?(既定 true), validate_only? }
export async function handlePushSend(request, env) {
  const auth = request.headers.get('Authorization') || '';
  if ((env.PUSH_ADMIN_TOKEN || '').length < 32 || auth !== `Bearer ${env.PUSH_ADMIN_TOKEN}`) return json({ ok: false, error: 'unauthorized' }, 401);
  let b;
  try { b = await request.json(); } catch { return json({ ok: false, error: 'invalid_json' }, 400); }
  const t = b.target || {};
  if (!b.title || !b.body || typeof b.title !== 'object' || typeof b.body !== 'object') return json({ ok: false, error: 'title_body_required' }, 400);
  const langs = t.lang ? [t.lang] : Object.keys(b.title).filter((l) => LANGS.includes(l));
  const plan = []; // { project, topic|token, lang }

  if (t.kind === 'all' || t.kind === 'lang') {
    for (const p of projects()) for (const l of langs) plan.push({ project: p, topic: `news_${l}`, lang: l });
    if (!t.lang && b.title.en) for (const p of projects()) plan.push({ project: p, topic: 'news_other', lang: 'en' });
  } else if (t.kind === 'app') {
    const a = pushApp(t.app);
    if (!a?.project) return json({ ok: false, error: 'unknown_app' }, 400);
    for (const l of langs) plan.push({ project: a.project, topic: `app_${a.slug}_${l}`, lang: l });
    if (!t.lang && b.title.en) plan.push({ project: a.project, topic: `app_${a.slug}_other`, lang: 'en' });
  } else if (t.kind === 'device' || t.kind === 'ticket') {
    const sql = t.kind === 'device'
      ? env.FEEDBACK_DB.prepare('SELECT token, project, lang FROM push_token WHERE device_id = ?').bind(clip(t.device_id, 64))
      : env.FEEDBACK_DB.prepare('SELECT p.token, p.project, p.lang FROM push_token p JOIN feedback f ON f.device_id = p.device_id AND f.app = p.app WHERE f.id = ?').bind(clip(t.ticket, 20).toUpperCase());
    for (const r of (await sql.all()).results) plan.push({ project: r.project, token: r.token, lang: r.lang });
  } else return json({ ok: false, error: 'bad_target' }, 400);

  if (b.dry_run !== false) return json({ ok: true, dry_run: true, sends: plan.length, plan: plan.map(({ token, ...x }) => ({ ...x, ...(token ? { token: `${token.slice(0, 8)}…` } : {}) })) });
  if (!env.FCM_SA_JSON) return json({ ok: false, error: 'not_configured' }, 500);

  let sent = 0, failed = 0;
  const errors = [];
  for (const s of plan.slice(0, 45)) { // 無料プランのサブリクエスト上限 50 の内側
    const r = await fcmSend(env, s.project, { token: s.token, topic: s.topic, title: pick(b.title, s.lang), body: pick(b.body, s.lang), data: { type: 'news', ...(b.data || {}) }, validateOnly: !!b.validate_only });
    if (r.ok) sent++;
    else {
      failed++;
      if (errors.length < 3) errors.push(r.error);
      if (r.unregistered && s.token) await env.FEEDBACK_DB.prepare('DELETE FROM push_token WHERE token = ?').bind(s.token).run();
    }
  }
  if (!b.validate_only) {
    await env.FEEDBACK_DB.prepare('INSERT INTO push_log (target, title, body, kind, sent, failed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(JSON.stringify(t), JSON.stringify(b.title), JSON.stringify(b.body), b.data?.type || 'news', sent, failed, Date.now()).run();
  }
  return json({ ok: true, sent, failed, skipped: Math.max(0, plan.length - 45), validate_only: !!b.validate_only, errors });
}

// --- FB 返信（!reply → POST /api/feedback/reply）からの自動プッシュ ---
const REPLY_TITLE = {
  ja: '開発者から返信が届きました', en: 'The developer replied to you', es: 'El desarrollador te respondió',
  pt: 'O desenvolvedor respondeu você', de: 'Der Entwickler hat dir geantwortet', ko: '개발자의 답장이 도착했어요', zh: '開發者回覆你了',
};

/** fb: { id, device_id, app, lang } → true（FCM が受け付けた）/ false（通知 OFF・旧版・未設定・失敗） */
export async function pushFeedbackReply(env, fb, text) {
  if (!fb.device_id || !env.FCM_SA_JSON || !env.FEEDBACK_DB) return false;
  try {
    const slug = pushApp(fb.app)?.slug || fb.app;
    const row = await env.FEEDBACK_DB.prepare('SELECT token, project, lang FROM push_token WHERE device_id = ? AND app = ? AND reply = 1').bind(fb.device_id, slug).first();
    if (!row) return false;
    // iOS のアイコンの数字: 端末の既読は分からないので、直近 30 日のこの端末・アプリへの返信数（上限 9）
    const { n } = await env.FEEDBACK_DB.prepare(
      'SELECT COUNT(*) AS n FROM feedback_reply r JOIN feedback f ON f.id = r.feedback_id WHERE f.device_id = ? AND f.app = ? AND r.created_at > ? AND r.auto = 0'
    ).bind(fb.device_id, fb.app, Date.now() - 30 * 864e5).first();
    const lang = REPLY_TITLE[row.lang] ? row.lang : (REPLY_TITLE[normLang(fb.lang)] ? normLang(fb.lang) : 'en');
    const r = await fcmSend(env, row.project, {
      token: row.token,
      title: REPLY_TITLE[lang],
      body: text.length > 80 ? `${text.slice(0, 80)}…` : text,
      data: { type: 'fb_reply', ticket: fb.id },
      badge: Math.max(1, Math.min(n, 9)),
    });
    if (!r.ok && r.unregistered) await env.FEEDBACK_DB.prepare('DELETE FROM push_token WHERE token = ?').bind(row.token).run();
    return r.ok;
  } catch (e) {
    console.log('pushFeedbackReply failed', String(e).slice(0, 200));
    return false;
  }
}
