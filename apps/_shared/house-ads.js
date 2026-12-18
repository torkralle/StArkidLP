/* St.Arkid 自社アプリ紹介カード（PWA 共通）
 * 置き場所: /apps/_shared/house-ads.js。site-worker.js が /apps/<slug>/app/ の HTML に <script defer> を差し込む。
 * 動き: 読み込み 40 秒後に下部へ小さなカードを 1 枚出し、15 秒触られなければ自動で引っ込む。
 *       出すのは 1 日 1 回まで。× で閉じたら 7 日出さない。いま開いているアプリ自身は出さない。
 *       iPhone/iPad は App Store、Android は Google Play、それ以外は両方のボタン。Android に無いアプリは Android で出さない。
 * 止め方: window.SK_HOUSE_ADS_OFF = true、または ?skads=off。確認用: ?skads=now（待たずに出す・回数制限なし）、&skos=ios|android|other、&sklang=ja|en
 * 文言の注意: 「広告なし」「課金なし」「完全無料」など料金・広告の有無には触れない。
 */
(function () {
  'use strict';
  if (window.SK_HOUSE_ADS_OFF || window.__skHouseAds) return;
  window.__skHouseAds = true;

  var q = new URLSearchParams(location.search);
  if (q.get('skads') === 'off') return;
  var force = q.get('skads') === 'now';

  // 紹介するアプリ。w = 出る重み（主力は 3）、langs = その言語の人にだけ出す
  var APPS = [
    { slug: 'shuchu', w: 3, ios: '6824512751', android: 'com.starkid.focusblock', color: '#1f6feb',
      name: { ja: '集中。', en: 'Shuchu' },
      text: { ja: 'アプリブロックで勉強・仕事に集中', en: 'Block distracting apps and get to work' } },
    { slug: 'dopagaki', w: 3, ios: '6833058321', color: '#16a34a',
      name: { ja: '歩いてドパガキ', en: 'Step Unlock' },
      text: { ja: '歩いた分だけスマホ時間が貯まる', en: 'Earn screen time with your steps' } },
    { slug: 'study-dopagaki', w: 2, ios: '6836186733', color: '#7c3aed',
      name: { ja: '勉強してドパガキ', en: 'Study Unlock' },
      text: { ja: '勉強するまでSNSも動画も開けない', en: 'Social apps stay locked until you study' } },
    { slug: 'nemurimix', w: 1, ios: '6836207093', android: 'com.torkralle.nemurimix', color: '#334155',
      name: { ja: 'ねむりミックス', en: 'Nemuri Mix' },
      text: { ja: '睡眠音を重ねて、やさしく起きる', en: 'Layer sleep sounds, wake up gently' } },
    { slug: 'wait', w: 1, ios: '6838607352', android: 'com.st.arkid.impulseCooldown', color: '#ea580c',
      name: { ja: '待った。', en: 'Wait.' },
      text: { ja: '衝動買いを冷却期間で防ぐ', en: 'Cool down before impulse buys' } },
    { slug: 'kanjiDrill', w: 1, ios: '6837885055', android: 'com.st.arkid.kanjiDrill', color: '#c73d48', langs: ['ja'],
      name: { ja: '漢字ドリル' },
      text: { ja: '級別4択で毎日練習できる漢字ドリル' } }
  ];

  var T = {
    ja: { label: 'St.Arkid のアプリ', ios: 'App Store で見る', android: 'Google Play で見る', close: '閉じる' },
    en: { label: 'App by St.Arkid', ios: 'View on App Store', android: 'View on Google Play', close: 'Close' }
  };

  // 各 PWA は CJK フォント対策で navigator.language を書き換えているので、languages[0] を見る
  var rawLang = q.get('sklang') || (navigator.languages && navigator.languages[0]) || navigator.language || 'ja';
  var lang = /^ja/i.test(rawLang) ? 'ja' : 'en';

  var ua = navigator.userAgent || '';
  var os = q.get('skos') ||
    (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'ios' :
     /Android/.test(ua) ? 'android' : 'other');

  var m = location.pathname.match(/\/apps\/([^/]+)\/app(\/|$)/);
  var here = m ? m[1] : (q.get('skhere') || '');

  var KEY = 'skHouseAds';
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  var st = load(), now = Date.now(), DAY = 864e5;
  if (!force && ((st.mute || 0) > now || now - (st.shown || 0) < DAY)) return;

  var pool = APPS.filter(function (a) {
    if (a.slug === here) return false;
    if (a.langs && a.langs.indexOf(lang) < 0) return false;
    if (os === 'android' && !a.android) return false;
    return true;
  });
  if (!pool.length) return;

  // 重み付きランダム。直前に出したアプリはなるべく避ける
  function pick() {
    var list = pool.length > 1 ? pool.filter(function (a) { return a.slug !== st.last; }) : pool;
    var sum = list.reduce(function (n, a) { return n + a.w; }, 0), r = Math.random() * sum;
    for (var i = 0; i < list.length; i++) { r -= list[i].w; if (r < 0) return list[i]; }
    return list[0];
  }

  function storeLinks(a) {
    var ref = encodeURIComponent('utm_source=starkid_pwa&utm_medium=house_ad&utm_campaign=' + (here || 'web'));
    var l = [];
    if (a.ios && os !== 'android') l.push({ kind: 'ios', href: 'https://apps.apple.com/app/id' + a.ios });
    if (a.android && os !== 'ios') l.push({ kind: 'android', href: 'https://play.google.com/store/apps/details?id=' + a.android + '&referrer=' + ref });
    return l;
  }

  var CSS =
    '#sk-hads{position:fixed;left:50%;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:2147482000;' +
    'width:min(420px,calc(100vw - 24px));transform:translate(-50%,calc(100% + 40px));opacity:0;' +
    'transition:transform .35s cubic-bezier(.2,.8,.2,1),opacity .35s;font:14px/1.35 -apple-system,BlinkMacSystemFont,"Hiragino Sans","Noto Sans JP","Segoe UI",Roboto,sans-serif;' +
    'color:#111;background:rgba(255,255,255,.96);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);' +
    'border-radius:16px;box-shadow:0 8px 28px rgba(0,0,0,.18),0 0 0 1px rgba(0,0,0,.06);box-sizing:border-box;padding:10px 40px 10px 10px;' +
    'display:flex;gap:10px;align-items:center;-webkit-tap-highlight-color:transparent}' +
    '#sk-hads.sk-on{transform:translate(-50%,0);opacity:1}' +
    '#sk-hads img{width:48px;height:48px;border-radius:11px;flex:none;box-shadow:0 0 0 1px rgba(0,0,0,.08)}' +
    '#sk-hads .sk-b{min-width:0;flex:1}' +
    '#sk-hads .sk-l{font-size:10.5px;letter-spacing:.02em;color:#6b7280;margin-bottom:1px}' +
    '#sk-hads .sk-n{font-weight:700;font-size:14.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#sk-hads .sk-t{font-size:12px;color:#374151;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '#sk-hads .sk-a{display:flex;gap:6px;margin-top:6px;flex-wrap:wrap}' +
    '#sk-hads .sk-a a{display:inline-block;padding:5px 11px;border-radius:999px;font-size:12px;font-weight:600;text-decoration:none;color:#fff;background:var(--sk-c,#111)}' +
    '#sk-hads .sk-a a+a{background:transparent;color:var(--sk-c,#111);box-shadow:inset 0 0 0 1.5px var(--sk-c,#111)}' +
    '#sk-hads .sk-x{position:absolute;top:4px;right:4px;width:32px;height:32px;border:0;border-radius:50%;background:transparent;' +
    'color:#6b7280;font-size:18px;line-height:32px;cursor:pointer;padding:0}' +
    '#sk-hads .sk-x:focus-visible,#sk-hads a:focus-visible{outline:2px solid #2563eb;outline-offset:2px}' +
    '@media (prefers-color-scheme:dark){#sk-hads{color:#f3f4f6;background:rgba(30,30,34,.94);box-shadow:0 8px 28px rgba(0,0,0,.5),0 0 0 1px rgba(255,255,255,.08)}' +
    '#sk-hads .sk-l,#sk-hads .sk-x{color:#9ca3af}#sk-hads .sk-t{color:#d1d5db}}' +
    '@media (prefers-reduced-motion:reduce){#sk-hads{transition:none}}';

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function show() {
    if (document.getElementById('sk-hads')) return;
    var a = pick(), t = T[lang], links = storeLinks(a);
    if (!links.length) return;
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    var el = document.createElement('aside');
    el.id = 'sk-hads';
    el.setAttribute('role', 'complementary');
    el.setAttribute('aria-label', t.label);
    el.style.setProperty('--sk-c', a.color);
    el.innerHTML =
      '<img src="/apps/' + a.slug + '/icon.webp" alt="" width="48" height="48" loading="lazy">' +
      '<div class="sk-b"><div class="sk-l">' + esc(t.label) + '</div>' +
      '<div class="sk-n">' + esc(a.name[lang] || a.name.ja) + '</div>' +
      '<div class="sk-t">' + esc(a.text[lang] || a.text.ja) + '</div>' +
      '<div class="sk-a">' + links.map(function (l) {
        return '<a href="' + l.href + '" target="_blank" rel="noopener" data-k="' + l.kind + '">' + esc(t[l.kind]) + '</a>';
      }).join('') + '</div></div>' +
      '<button type="button" class="sk-x" aria-label="' + esc(t.close) + '">×</button>';
    document.body.appendChild(el);

    st.shown = Date.now(); st.last = a.slug; save(st);
    requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.add('sk-on'); }); });

    var auto = null, touched = false;
    function hide() {
      clearTimeout(auto);
      el.classList.remove('sk-on');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 400);
    }
    function arm() { clearTimeout(auto); if (!touched) auto = setTimeout(hide, 15000); }
    // 触っている間（指・マウス・フォーカス）は引っ込めない
    ['pointerenter', 'focusin', 'touchstart'].forEach(function (ev) {
      el.addEventListener(ev, function () { touched = true; clearTimeout(auto); }, { passive: true });
    });
    el.querySelector('.sk-x').addEventListener('click', function () {
      st.mute = Date.now() + 7 * DAY; save(st); hide();
    });
    el.querySelectorAll('.sk-a a').forEach(function (link) { link.addEventListener('click', function () { setTimeout(hide, 300); }); });
    arm();
  }

  function start() { setTimeout(show, force ? 600 : 40000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
