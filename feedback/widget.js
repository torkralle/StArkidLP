// バグ報告・要望フォーム。<div data-stfb-badge> に訴求バッジ、<div data-stfb data-app="slug" data-app-name="名前"> にフォームを描き、/api/feedback へ送る
// アプリ名は data-app → ?app= の順に取る。どちらも無ければアプリ名の入力欄を出す。表示はブラウザが日本語なら日本語、それ以外は英語
(function () {
  var ENDPOINT = 'https://st.arkid.jp/api/feedback';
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
      '<div class="stfb-hp" aria-hidden="true"><label>Website<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>' +
      '<button type="submit" class="stfb-submit">' + T.submit + '</button>' +
      '<div class="stfb-status" role="status" aria-live="polite"></div>' +
      '<div class="stfb-alt">' + T.alt + '</div>' +
      '</form>';

    var form = box.querySelector('form');
    var btn = form.querySelector('.stfb-submit');
    var status = form.querySelector('.stfb-status');
    var msg = form.elements.message;
    form.addEventListener('change', function (e) {
      if (e.target.name === 'type') msg.placeholder = T.placeholder[e.target.value];
    });
    function show(text, cls) { status.textContent = text; status.className = 'stfb-status ' + cls; }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var message = msg.value.trim();
      var email = form.elements.email.value.trim();
      if (!message) { show(T.empty, 'err'); msg.focus(); return; }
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
