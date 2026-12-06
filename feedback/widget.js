// バグ報告・要望フォーム。<div data-stfb-badge> に訴求バッジ、<div data-stfb data-app="slug" data-app-name="名前"> にフォームを描き、/api/feedback へ送る
// アプリ名は data-app → ?app= の順に取る。どちらも無ければアプリ名の入力欄を出す。表示はブラウザが日本語なら日本語、それ以外は英語
// 匿名返信: ブラウザごとのランダム ID（localStorage）を送信に付け、/api/feedback/replies で開発者の返信をフォームの上に出す（アプリの feedback_sheet.dart と同じ）
(function () {
  var ENDPOINT = 'https://st.arkid.jp/api/feedback';
  var ID_KEY = 'st_feedback_device_id', SEEN_KEY = 'st_feedback_seen_reply_id';
  var ja = /^ja\b/i.test(navigator.language || '');
  var T = ja ? {
    pill: 'バグ報告・ご要望 受付中',
    title: 'バグ報告・機能のご要望をお待ちしています！',
    promise: 'いただいたご連絡には <strong>24時間以内に返信</strong>し、<strong>1週間以内に修正・反映</strong>します。',
    cta: '10秒で送る ↓',
    head: 'バグ報告・ご要望を送る',
    types: { bug: '🐛 バグ報告', feature: '💡 機能要望', other: '💬 その他' },
    app: 'アプリ名',
    message: '内容（必須）',
    placeholder: { bug: '例: ○○の画面でボタンを押すと止まる', feature: '例: ○○できるようにしてほしい', other: 'ご自由にお書きください' },
    email: '返信先メールアドレス（任意）',
    emailHint: '24時間以内の返信をご希望の場合はご入力ください',
    submit: '送信する',
    sending: '送信中…',
    ok: 'ありがとうございます！届きました。1週間以内に修正・反映します。',
    okMail: 'ありがとうございます！届きました。24時間以内にメールで返信します。',
    empty: '内容を入力してください。',
    badMail: 'メールアドレスの形式をご確認ください。',
    limited: '送信が続いています。1分ほど待ってからお試しください。',
    fail: '送信に失敗しました。お手数ですが info@st.arkid.jp へメールでお送りください。',
    alt: 'メールの場合: <a href="mailto:info@st.arkid.jp">info@st.arkid.jp</a>',
    tooShort: 'もう少しくわしく書いてください。',
    replyNote: 'メールアドレスが無くても、開発者からの返信はこのページ（同じブラウザ）に表示されます。',
    repliesHead: '開発者からの返信',
    yours: 'あなたの送信',
    fresh: '新着',
  } : {
    pill: 'Bug reports & requests welcome',
    title: 'Found a bug or have an idea? Tell us!',
    promise: 'We <strong>reply within 24 hours</strong> and <strong>fix/ship within 1 week</strong>!',
    cta: 'Send in 10 seconds ↓',
    head: 'Send a bug report or request',
    types: { bug: '🐛 Bug', feature: '💡 Feature request', other: '💬 Other' },
    app: 'App name',
    message: 'Message (required)',
    placeholder: { bug: 'e.g. The app freezes when I tap ...', feature: 'e.g. I wish I could ...', other: 'Anything you like' },
    email: 'Your email (optional)',
    emailHint: 'Enter it if you want a reply within 24 hours',
    submit: 'Send',
    sending: 'Sending…',
    ok: 'Thank you! We got it and will fix/ship within 1 week.',
    okMail: 'Thank you! We got it and will reply by email within 24 hours.',
    empty: 'Please write a message.',
    badMail: 'Please check your email address.',
    limited: 'Too many messages. Please wait a minute and try again.',
    fail: 'Could not send. Please email info@st.arkid.jp instead.',
    alt: 'Or email us: <a href="mailto:info@st.arkid.jp">info@st.arkid.jp</a>',
    tooShort: 'Please tell us a little more.',
    replyNote: 'Even without an email, replies from the developer will appear on this page (in this browser).',
    repliesHead: 'Replies from the developer',
    yours: 'You wrote',
    fresh: 'New',
  };
  var params = new URLSearchParams(location.search);

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }

  function osName() {
    var ua = navigator.userAgent;
    var m = ua.match(/iPhone OS ([\d_]+)|iPad.*OS ([\d_]+)|Android ([\d.]+)|Mac OS X ([\d_]+)|Windows NT ([\d.]+)/);
    if (!m) return (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '';
    var names = ['iOS', 'iPadOS', 'Android', 'macOS', 'Windows'];
    for (var i = 1; i < m.length; i++) if (m[i]) return names[i - 1] + ' ' + m[i].replace(/_/g, '.');
    return '';
  }

  // かな・漢字・ハングルは 1 字 3、ほかの空白以外は 1。10 未満は送らない（site-worker.js の feedbackWeight と同じ）
  function longEnough(text) {
    var w = 0;
    for (var c of text) if (c.trim()) w += /[぀-ヿ㐀-鿿가-힯豈-﫿]/.test(c) ? 3 : 1;
    return w >= 10;
  }

  function store(key, value) {
    try { if (value === undefined) return localStorage.getItem(key); localStorage.setItem(key, value); } catch (e) { return null; }
  }

  // 送信のときだけ作る（見ただけの人には ID を作らない）
  function deviceId(create) {
    var id = store(ID_KEY);
    if (id || !create || !window.crypto) return id;
    var b = new Uint8Array(16);
    crypto.getRandomValues(b);
    id = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    store(ID_KEY, id);
    return id;
  }

  function fmtDate(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
  }

  function loadReplies(el, app) {
    var id = deviceId(false);
    if (!id) return;
    fetch(ENDPOINT + '/replies?device_id=' + encodeURIComponent(id) + (app ? '&app=' + encodeURIComponent(app) : ''), { cache: 'no-store' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (!data || !data.items || !data.items.length) return;
        var seen = Number(store(SEEN_KEY)) || 0;
        el.innerHTML = '<div class="stfb-replies-head">' + T.repliesHead + '</div>' + data.items.map(function (it) {
          return '<div class="stfb-reply-item"><div class="stfb-reply-mine">' + T.yours + '（' + fmtDate(it.created_at) + '）: ' + esc(it.message) + '</div>' +
            it.replies.map(function (r) {
              return '<div class="stfb-reply">' + (r.id > seen ? '<span class="stfb-new">' + T.fresh + '</span> ' : '') +
                esc(r.body).replace(/\n/g, '<br>') + '<span class="stfb-reply-date">' + fmtDate(r.created_at) + '</span></div>';
            }).join('') + '</div>';
        }).join('');
        el.hidden = false;
        if (data.latest_reply_id > seen) store(SEEN_KEY, String(data.latest_reply_id));
      }).catch(function () {});
  }

  document.querySelectorAll('[data-stfb-badge]').forEach(function (el) {
    el.outerHTML = '<a class="stfb-badge" href="#feedback"><span class="stfb-badge-pill">' + T.pill + '</span>' +
      '<span class="stfb-badge-title">' + T.title + '</span><span class="stfb-badge-promise">' + T.promise + '</span>' +
      '<span class="stfb-badge-cta">' + T.cta + '</span></a>';
  });

  document.querySelectorAll('[data-stfb]').forEach(function (box) {
    var app = box.getAttribute('data-app') || params.get('app') || '';
    var appName = box.getAttribute('data-app-name') || params.get('name') || '';
    var initial = T.types[params.get('type')] ? params.get('type') : 'bug';
    box.id = box.id || 'feedback';
    box.classList.add('stfb');
    box.innerHTML =
      '<div class="stfb-head">' + T.head + (appName ? ' — ' + esc(appName) : '') + '</div>' +
      '<div class="stfb-promise">' + T.promise + '</div>' +
      '<div class="stfb-replies" hidden></div>' +
      '<form novalidate>' +
      '<fieldset class="stfb-types">' + Object.keys(T.types).map(function (k) {
        return '<label><input type="radio" name="type" value="' + k + '"' + (k === initial ? ' checked' : '') + '><span>' + T.types[k] + '</span></label>';
      }).join('') + '</fieldset>' +
      (app ? '' : '<label class="stfb-field" for="stfb-app">' + T.app + '</label><input type="text" id="stfb-app" name="appName" maxlength="80">') +
      '<label class="stfb-field" for="stfb-msg">' + T.message + '</label>' +
      '<textarea id="stfb-msg" name="message" maxlength="3000" required placeholder="' + T.placeholder[initial] + '"></textarea>' +
      '<label class="stfb-field" for="stfb-email">' + T.email + '</label>' +
      '<input type="email" id="stfb-email" name="email" maxlength="200" autocomplete="email" inputmode="email">' +
      '<div class="stfb-hint">' + T.emailHint + '</div>' +
      '<div class="stfb-hint">' + T.replyNote + '</div>' +
      '<div class="stfb-hp" aria-hidden="true"><label>Website<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>' +
      '<button type="submit" class="stfb-submit">' + T.submit + '</button>' +
      '<div class="stfb-status" role="status" aria-live="polite"></div>' +
      '<div class="stfb-alt">' + T.alt + '</div>' +
      '</form>';

    var form = box.querySelector('form');
    var btn = form.querySelector('.stfb-submit');
    var status = form.querySelector('.stfb-status');
    var msg = form.elements.message;
    loadReplies(box.querySelector('.stfb-replies'), app);
    form.addEventListener('change', function (e) {
      if (e.target.name === 'type') msg.placeholder = T.placeholder[e.target.value];
    });
    function show(text, cls) { status.textContent = text; status.className = 'stfb-status ' + cls; }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var message = msg.value.trim();
      var email = form.elements.email.value.trim();
      if (!message) { show(T.empty, 'err'); msg.focus(); return; }
      if (!longEnough(message)) { show(T.tooShort, 'err'); msg.focus(); return; }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { show(T.badMail, 'err'); return; }
      btn.disabled = true; btn.textContent = T.sending; show('', '');
      fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          app: app || 'unknown',
          appName: appName || (form.elements.appName ? form.elements.appName.value.trim() : ''),
          type: form.elements.type.value,
          message: message,
          email: email,
          website: form.elements.website.value,
          device_id: deviceId(true) || undefined,
          platform: 'web',
          os: osName(),
          url: location.href,
          screen: screen.width + 'x' + screen.height + '@' + (window.devicePixelRatio || 1),
          lang: navigator.language || '',
          ua: navigator.userAgent,
        }),
      }).then(function (res) {
        if (res.ok) { form.reset(); msg.placeholder = T.placeholder.bug; show(email ? T.okMail : T.ok, 'ok'); return; }
        show(res.status === 429 ? T.limited : T.fail, 'err');
      }).catch(function () { show(T.fail, 'err'); }).then(function () {
        btn.disabled = false; btn.textContent = T.submit;
      });
    });
  });
})();
