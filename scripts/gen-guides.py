#!/usr/bin/env python3
"""分野別の学習ガイド（apps/guide/ と apps/guide/<分野>/）を作り直す。

見た目は apps/takkenDrill/index.html の <style> を使う。文面を直すときはこのファイルを直して流し直す。
広告（アフィリエイト）リンクを足すときは PAGES の 'ads' に (名前, 説明, URL) を入れる。
入れると「PR」見出しと広告の断り書きが自動で出る（無いページは「広告リンクなし」と出る）。
使い方: python3 scripts/gen-guides.py && python3 scripts/gen-sitemap.py
"""
import re, json
from html import escape as e
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = 'https://st.arkid.jp/apps/guide/'
UPDATED = '2026-12-24'
STYLE = re.search(r'<style>(.*?)</style>', (ROOT / 'apps/takkenDrill/index.html').read_text(), re.S).group(1) + '''
    .g-cards { display: grid; gap: 12px; margin: 16px 0; }
    .g-card { display: flex; gap: 16px; align-items: flex-start; background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 16px 18px; color: var(--white); text-decoration: none; }
    .g-card:hover { border-color: var(--accent); }
    .g-card img { border-radius: 12px; flex: none; }
    .g-card b { display: block; font-size: 15px; line-height: 1.6; }
    .g-card span { display: block; font-size: 13px; line-height: 1.8; color: var(--gray-light); }
    .g-table { overflow-x: auto; margin: 16px 0; }
    .g-table table { border-collapse: collapse; width: 100%; min-width: 560px; font-size: 14px; line-height: 1.7; }
    .g-table th, .g-table td { border-bottom: 1px solid var(--line); padding: 10px 12px; text-align: left; vertical-align: top; color: var(--gray-light); }
    .g-table th { color: var(--white); font-weight: 500; }
    .g-src { font-size: 13px; }
    .g-pr { display: inline-block; font-size: 12px; border: 1px solid currentColor; border-radius: 4px; padding: 0 6px; margin-right: 8px; }
'''

# アプリ: フォルダ名 -> (名前, 一言)
APPS = {
    'takkenDrill': ('宅建 一問一答ドリル', '4分野151問の○×問題。根拠条文つきの解説と50問の模擬試験'),
    'fp3Drill': ('FP3級 合格ドリル', '学科6分野154問。60問・90分の模試つき'),
    'itPassport': ('ITパスポート ドリル', '3分野600問と用語251語。100問・120分の模試つき'),
    'tourokuHanbaisha': ('登録販売者 試験ドリル', '5つの試験項目に沿った150問。120問・240分の模試つき'),
    'kikenbutsuOtsu4': ('危険物乙4 合格ドリル', '3科目155問。35問・2時間の模試つき'),
    'hishoKentei': ('秘書検定ドリル 2級・3級', '5領域632問と模試。敬語の早見表や席次の図も収録'),
    'eitangoDrill': ('英単語ドリル', '基本語からビジネス英語まで195問の4択。例文と和訳つき'),
    'offline-eigo': ('オフライン英語', '圏外でもスマホの中のAIと英会話を練習できる。英単語・英作文も'),
    'medical-wordbook': ('医療英単語', '医学英語の単語帳。フラッシュカードと音声読み上げに対応'),
    'typing-run': ('タイピングラン', '英単語を打って障害物をこわすタイピングゲーム'),
    'kangoKokushi': ('看護師国試 一問一答ドリル', '7分野228問の4択。選択肢ごとの解説つき'),
    'kaigoFukushi': ('介護福祉士 国試ドリル', '13科目698問の5択。A・B・Cパート別の模試つき'),
    'iryoJimu': ('医療事務ドリル', '6分野600問と点数計算の練習'),
    'menkyoGakka': ('普通免許 学科ドリル', '仮免・本免の学科を○×で対策。タイマー付きの模試つき'),
    'mechanic-exam': ('整備士3級 合格ドリル', '4分野1,976問。本番形式の模試と用語集つき'),
    'carquiz': ('クルマ通検定', 'メカ・名車など7ジャンル318問のクイズ'),
}

# 解説記事（scripts/articles/）。gen-articles.py が作る。ここでは一覧と分野ページからのリンクに使う
_ART = ROOT / 'scripts/articles'
_META = json.loads((_ART / '_meta.json').read_text())
ARTICLES = [dict(m, **json.loads((_ART / f'{m["slug"]}.json').read_text())) for m in _META['articles'] if (_ART / f'{m["slug"]}.json').exists()]
FIELD_GROUPS = {'shikaku': ('qual',), 'eigo': ('lang',), 'iryo-kaigo': ('med',), 'it': (), 'menkyo': ('car',)}
FIELD_EXTRA = {'it': ('itpass-exam', 'itpass-keisan')}

STUDYING = ('スタディング', '宅建士・FP・ITパスポート・登録販売者・簿記などのオンライン講座。無料で試せる講座がある', 'https://studying.jp/')
AGAROOT = ('アガルートアカデミー', '宅建・FP などのオンライン講座', 'https://www.agaroot.jp/')
UCAN = ('ユーキャン', '登録販売者・危険物取扱者・秘書検定・医療事務・介護福祉士などの通信講座', 'https://www.u-can.co.jp/')

PAGES = {
 'shikaku': {
  'title': '資格試験の勉強の進め方と講座の選び方',
  'sub': '宅建・FP3級・登録販売者・簿記3級・危険物乙4・秘書検定',
  'desc': '宅建・FP3級・登録販売者・簿記3級・危険物乙4の試験の形式を一覧にまとめ、独学と通信講座の選び分け、講座を比べるときの見方、無料の問題演習アプリを紹介します。',
  'lead': '働きながら、学びながら受ける人が多い資格を集めました。試験の形式を先に知っておくと、独学で足りるか、講座を使うかを決めやすくなります。',
  'body': [
   ('試験の形式', [
    ('table', ['試験', '形式と時間', '合格の目安', '受験手数料・時期'], [
     ['宅建士', '四肢択一 50問・2時間（登録講習の修了者は45問）', '年によって変わる', '8,200円。毎年10月の第3日曜'],
     ['FP3級（学科）', '60問・90分のCBT', '60点中36点以上', '4,000円＋事務手数料。休止期間を除き通年'],
     ['FP3級（実技）', '60分のCBT。日本FP協会は20問、きんざいは事例5題', '6割以上', '4,000円＋事務手数料。休止期間を除き通年'],
     ['登録販売者', '120問・240分', '全体で7割以上、かつ項目ごとの基準点', '都道府県ごとに日程と手数料が違う'],
     ['日商簿記3級', '3題以内・60分', '70%以上', '年3回の統一試験と、会場ごとのネット試験'],
     ['危険物 乙4', '五肢択一 35問・2時間', '3科目それぞれ60%以上', '5,300円。受験資格なし'],
    ]),
    ('p', '合格点が決まっている試験と、宅建のように年によって変わる試験があります。登録販売者の項目ごとの基準点は、受ける都道府県の実施要項で確かめてください。'),
   ]),
   ('独学と講座、どちらが向いているか', [
    ('ul', ['<b>独学が向く人</b>: 試験範囲の一部をすでに知っている、テキストを読み進める習慣がある、費用を抑えたい',
            '<b>講座が向く人</b>: 法律や計算が初めて、勉強の順番を決めてほしい、質問できる相手がほしい',
            '<b>迷うとき</b>: 市販のテキストを1章だけ読み、問題を20〜30問解いてみる。解説を読んでも分からない所が多ければ、講座の無料体験を試す']),
    ('p', 'FP3級・危険物乙4・秘書検定3級は、範囲が比較的せまく、独学から始めやすい試験です。宅建は法律の範囲が広いので、早めに計画を立てるのがおすすめです。'),
   ]),
   ('講座を比べるときの見方', [
    ('ul', ['受けたい年度の試験に対応しているか（法改正の反映を含む）', '質問の回数と、答えが返ってくるまでの日数',
            '受講できる期限と、試験に落ちたときの延長の有無', '教材が動画中心か、紙のテキスト中心か', '返金や割引の条件（合格した場合だけ、期間内だけなど）']),
   ]),
  ],
  'links': [STUDYING, AGAROOT, UCAN],
  'apps': ['takkenDrill', 'fp3Drill', 'tourokuHanbaisha', 'kikenbutsuOtsu4', 'hishoKentei'],
  'faq': [('アプリだけで合格できますか？', 'アプリは問題演習と復習のための道具です。初めて学ぶ分野は、テキストか講座で全体を一度学んでから使うと身につきやすくなります。'),
          ('登録販売者の受験に実務経験は必要ですか？', '受験に実務経験は要りません。ただし、合格後に店舗の管理者になるには、別に実務・業務経験の条件があります。')],
  'src': [('宅建試験の概要（不動産適正取引推進機構）', 'https://www.retio.or.jp/exam/exam_detail'), ('3級FP技能検定（日本FP協会）', 'https://www.jafp.or.jp/exam/outline/3fp.shtml'),
          ('3級FP技能検定（きんざい）', 'https://www.kinzai.or.jp/exam-fp/3kyu/'), ('簿記3級（日本商工会議所）', 'https://www.kentei.ne.jp/bookkeeping/class3/exam'),
          ('危険物取扱者試験（消防試験研究センター）', 'https://www.shoubo-shiken.or.jp/kikenbutsu/annai/way.html')],
 },
 'eigo': {
  'title': '英語学習の選び方', 'sub': '英単語・AI英会話・オンライン英会話・留学',
  'desc': '英単語、AI英会話、オンライン英会話、留学の違いと、目的に合わせた選び方をまとめました。無料で始められる英語学習アプリも紹介します。',
  'lead': '英語の勉強は、目的で選ぶと続けやすくなります。単語を増やす、話す回数を増やす、環境ごと変える、の3つに分けて考えます。',
  'body': [
   ('方法ごとの違い', [
    ('table', ['方法', '伸ばしやすい力', '向いている人', '気をつけたいこと'], [
     ['単語・例文アプリ', '読む・聞くの土台', '通学や通勤のすき間に進めたい人', '覚えるだけでは話せるようにならない'],
     ['AI英会話', '声に出す量、言い回し', '人と話すのが緊張する人、時間が不規則な人', '間違いの指摘が正しいとは限らない'],
     ['オンライン英会話', '相手に合わせたやりとり', '決まった時間を作れる人', '予約の取りやすさと講師の相性に差がある'],
     ['留学・ワーキングホリデー', '生活の中で使う力', 'まとまった期間を取れる人', '学費のほかに、生活費・保険・ビザの費用がかかる'],
    ])]),
   ('進め方の例', [
    ('ul', ['<b>最初の1か月</b>: 基本の単語と例文を毎日10〜15分。声に出して読む', '<b>2か月目から</b>: 覚えた例文を使い、AIを相手に短い会話を練習する',
            '<b>慣れてきたら</b>: オンライン英会話で人と話す。聞き返されたところを次の練習に回す'])]),
   ('有料サービスを選ぶときの見方', [
    ('ul', ['無料体験の期間と、終わったあとに自動で課金されるか', '1回の長さと、1日に使える回数', '自分のレベルから始められる教材があるか', '解約の方法と締め切り日'])]),
   ('留学を考えるとき', [
    ('p', '費用は、国・期間・学校・時期で大きく変わります。見積もりは2社以上から取り、学費以外（航空券・滞在費・保険・ビザ）が含まれるかをそろえて比べてください。「無料」とうたうサービスは、何が無料で、何が自己負担かを先に確かめるのが大切です。')]),
  ],
  'apps': ['offline-eigo', 'eitangoDrill', 'typing-run', 'medical-wordbook'],
  'faq': [('AI英会話とオンライン英会話は、どちらを先に始めるとよいですか？', '話すこと自体に慣れていないなら、時間を気にせず何度でも言い直せるAI英会話が始めやすい方法です。慣れたら、人との会話も加えてみてください。')],
 },
 'iryo-kaigo': {
  'title': '看護・介護・医療事務の資格と働き方', 'sub': '看護師国試・介護福祉士・医療事務',
  'desc': '看護師国家試験と介護福祉士国家試験の日程、介護福祉士の実務経験ルートとパート合格、医療事務の学び方、転職サービスを使うときの見方をまとめました。',
  'lead': '医療と介護の仕事には、国家試験が必要なものと、資格がなくても始められるものがあります。試験の準備と、仕事の選び方をまとめました。',
  'body': [
   ('看護師国家試験', [
    ('p', '第116回は2027年2月14日（日）に行われ、合格発表は3月24日の予定です。直前期は、必修問題の取りこぼしを減らす復習を優先すると安心です。')]),
   ('介護福祉士国家試験', [
    ('p', '第39回の筆記試験は2027年1月31日（日）、125問です。合格発表は3月23日の予定です。'),
    ('ul', ['<b>実務経験ルート</b>: 従業期間3年以上（1,095日以上）、従事日数540日以上に加えて、実務者研修の修了などが必要です',
            '<b>パート合格</b>: 試験を3つのパートに分けて合否を判定します。合格したパートは翌々年の試験まで免除されます'])]),
   ('医療事務', [
    ('p', '医療事務の仕事に、国家資格は必要ありません。民間の資格や講座は、保険制度とレセプト（診療報酬明細書）の基礎を順番に学ぶために使います。未経験で応募するなら、点数計算の基本を説明できるようにしておくと役に立ちます。')]),
   ('転職サービスを使うときの見方', [
    ('ul', ['夜勤の回数、残業、休日の数を、求人票と面接の両方で確かめる', '連絡の方法と頻度を、登録のときに伝える', '1社だけで決めず、ハローワークや職場の公式の募集とも比べる', '資格取得の支援がある職場は、退職したときの返金の条件も確かめる'])]),
  ],
  'links': [UCAN],
  'apps': ['kangoKokushi', 'kaigoFukushi', 'iryoJimu', 'medical-wordbook'],
  'faq': [('介護の仕事は、資格がなくても始められますか？', '始められる職場があります。働きながら研修を受け、実務経験を積んで介護福祉士を目指す道もあります。')],
  'src': [('看護師国家試験の施行（厚生労働省）', 'https://www.mhlw.go.jp/kouseiroudoushou/shikaku_shiken/kangoshi/'), ('介護福祉士国家試験（社会福祉振興・試験センター）', 'https://www.sssc.or.jp/kaigo/tetsuzuki.html'),
          ('パート合格（社会福祉振興・試験センター）', 'https://www.sssc.or.jp/kaigo/info/info_part.html')],
 },
 'it': {
  'title': 'ITの学び始めとITパスポート', 'sub': 'ITパスポート・プログラミングスクール・IT転職',
  'desc': 'ITパスポート試験の形式と合格基準、2027年の試験休止と制度変更の注意、プログラミングスクールとIT転職の相談サービスの選び方をまとめました。',
  'lead': 'ITの基礎を確かめたい人から、ITの仕事に移りたい人までに向けて、最初の一歩の選び方をまとめました。',
  'body': [
   ('ITパスポート試験の形式', [
    ('table', ['項目', '内容'], [['問題と時間', '四肢択一 100問・120分（CBT）'], ['合格基準', '総合600点以上、かつ3分野がそれぞれ300点以上（各1,000点満点）'], ['受験手数料', '7,500円（税込）']]),
    ('p', '<b>2027年に受ける人への注意</b>: 試験は2026年12月28日からいったん休止し、申込みは2027年1月12日、試験は1月19日に再開する予定です。2027年4月以降は新しい制度に変わる予定なので、申し込む前に IPA の案内を確かめてください。')]),
   ('目的別の始め方', [
    ('ul', ['<b>仕事でITの言葉が分からず困っている</b>: ITパスポートの用語と問題演習から始める',
            '<b>プログラミングが自分に合うか知りたい</b>: 無料の教材で小さなものを1つ作ってみる。お金をかけるのはそのあとで十分',
            '<b>ITの仕事に移りたい</b>: 作ったものを見せられる状態にしてから、相談サービスやスクールを比べる'])]),
   ('スクールや転職相談を選ぶときの見方', [
    ('ul', ['「転職できる」とある場合、対象の年齢・地域・職種の条件', '紹介される仕事の中身（開発、運用、客先への常駐など）', '総額、分割払いの手数料、途中でやめたときの返金', '無料相談で、その場の契約を急がせないか']),
    ('p', 'ITパスポートは基礎知識を示す試験で、これだけでエンジニアの採用が決まるものではありません。開発の仕事を目指すなら、作ったものと合わせて伝えるのがおすすめです。')]),
  ],
  'links': [STUDYING],
  'apps': ['itPassport'],
  'faq': [('ITパスポートは文系でも受かりますか？', '受験資格はなく、経営や法務の問題も出るので、文系の人も多く学べる内容です。計算問題とテクノロジ系の用語に早めに慣れておくと安心です。')],
  'src': [('ITパスポート試験（IPA）', 'https://www.ipa.go.jp/shiken/kubun/ip.html'), ('試験の休止と再開の予定（IPA）', 'https://www.ipa.go.jp/shiken/2026/cbt-202701-yotei.html'), ('出題範囲と合格基準', 'https://www3.jitec.ipa.go.jp/JitesCbt/html/about/range.html')],
 },
 'menkyo': {
  'title': '運転免許の取り方と学科の対策', 'sub': '合宿免許・通学・学科試験',
  'desc': '普通免許を合宿で取るか通学で取るかの選び方、教習所を比べるときの確認点、仮免と本免の学科試験の対策をまとめました。',
  'lead': '普通免許は、合宿と通学のどちらで取るかで、かかる期間と予定の立て方が変わります。学科試験の対策と合わせてまとめました。',
  'body': [
   ('合宿と通学の違い', [
    ('table', ['', '合宿', '通学'], [['期間', '決まった日程で集中して進む', '自分の予定に合わせて進める'], ['向いている人', '休みをまとめて取れる人', '学校や仕事を続けながら通いたい人'],
      ['費用の見方', '宿泊・食事・交通費が含まれるか', '追加の教習料と、予約の取りやすさ'], ['気をつけたいこと', '延泊になったときの費用と日程', '教習の期限が切れないように通う'] ])]),
   ('教習所を選ぶときの確認点', [
    ('ul', ['技能教習や検定をやり直したときの追加料金', 'AT限定とMTの料金の差', '合宿なら、部屋の種類・食事・現地までの交通費', '繁忙期（春休み・夏休み）の料金と空き', 'キャンセル料がかかり始める日'])]),
   ('学科試験の進め方', [
    ('p', '学科試験は、仮免許と本免許の2回あります。どちらも○×で答える形式で、「必ず」「すべて」などの言い切りや、数字の違いで間違えやすいのが特徴です。'),
    ('ul', ['標識・標示は、絵と意味を先に覚える', '数字（距離・速度・時間）は、まとめて書き出して比べる', '間違えた問題は、なぜ×なのかを自分の言葉で言えるようにする'])]),
   ('クルマの仕事に興味がある人へ', [('p', '自動車整備士を目指す人向けに、三級自動車整備士（総合）の学科対策アプリも公開しています。')]),
  ],
  'apps': ['menkyoGakka', 'mechanic-exam', 'carquiz'],
  'faq': [('学科の勉強はいつ始めるとよいですか？', '入校の前に標識と基本のルールに目を通しておくと、教習の内容が頭に入りやすくなります。')],
 },
}


def block(b):
    if b[0] == 'p': return f'  <p>{b[1]}</p>'
    if b[0] == 'ul': return '  <ul>' + ''.join(f'<li>{x}</li>' for x in b[1]) + '</ul>'
    head = ''.join(f'<th scope="col">{x}</th>' for x in b[1])
    rows = ''.join('<tr>' + f'<th scope="row">{r[0]}</th>' + ''.join(f'<td>{x}</td>' for x in r[1:]) + '</tr>' for r in b[2])
    return f'  <div class="g-table"><table><thead><tr>{head}</tr></thead><tbody>{rows}</tbody></table></div>'


def shell(url, title, desc, crumbs, main, graph):
    ld = json.dumps({'@context': 'https://schema.org', '@graph': graph}, ensure_ascii=False, indent=1)
    t = f'{title} — St.Arkid'
    return f'''<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- scripts/gen-guides.py で生成。直接直さない -->
  <title>{e(t)}</title>
  <meta name="description" content="{e(desc)}">
  <meta name="robots" content="index, follow">
  <link rel="canonical" href="{url}">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <meta property="og:title" content="{e(t)}">
  <meta property="og:description" content="{e(desc)}">
  <meta property="og:type" content="article">
  <meta property="og:url" content="{url}">
  <meta property="og:image" content="https://st.arkid.jp/ogp.png">
  <meta property="og:locale" content="ja_JP">
  <meta property="og:site_name" content="St.Arkid">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">
{ld}
  </script>
  <style>{STYLE}</style>
</head>
<body>
<header>
  <a href="/apps/" class="header-logo">St<span>.</span>Arkid<span class="header-logo-sub">/ Apps</span></a>
  <nav class="header-nav"><a href="/apps/">アプリ一覧</a><a href="/apps/guide/">学習ガイド</a></nav>
</header>
<main>
  <nav class="crumbs" aria-label="パンくずリスト"><a href="/">St.Arkid</a> › <a href="/apps/">自社アプリ</a> › {crumbs}</nav>
{main}
</main>
<footer>
  <a href="/" class="footer-logo">St<span>.</span>Arkid</a>
  <nav class="footer-nav" aria-label="フッターナビゲーション">
    <a href="/apps/guide/">学習ガイド</a> <a href="/apps/">アプリ一覧</a> <a href="/company/">会社概要</a> <a href="/privacy">プライバシーポリシー</a>
  </nav>
  <div class="footer-copy">© 2026 St.Arkid. All rights reserved.</div>
</footer>
</body>
</html>
'''


def crumb_ld(items):
    return {'@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': u} for i, (n, u) in enumerate(items)]}


TOP = [('St.Arkid', 'https://st.arkid.jp/'), ('自社アプリ', 'https://st.arkid.jp/apps/'), ('学習ガイド', BASE)]
for slug, p in PAGES.items():
    url = f'{BASE}{slug}/'
    ads = p.get('ads', [])
    m = ['  <p class="eyebrow">Study Guide</p>', f'  <h1>{p["title"]}<small>{p["sub"]}</small></h1>',
         f'  <p class="lead">{p["lead"]}</p>']
    m.append('  <p class="notice">' + ('このページには広告（アフィリエイトリンク）を含みます。広告には「PR」と表示しています。' if ads else
             'このページに広告リンクはありません。今後載せるときは、その場所に「PR」と表示します。') + f'<br>制度や料金は {UPDATED} 時点の内容です。申し込む前に公式サイトで確かめてください。</p>')
    for h, blocks in p['body']:
        m.append(f'  <h2>{h}</h2>'); m += [block(b) for b in blocks]
    if ads:
        m.append('  <h2><span class="g-pr">PR</span>おすすめの講座・サービス</h2>\n  <div class="g-cards">' + ''.join(
            f'<a class="g-card" href="{e(u)}" rel="sponsored nofollow noopener" target="_blank"><div><b>{e(n)}</b><span>{e(d)}</span></div></a>' for n, d, u in ads) + '</div>')
    if p.get('links'):
        m.append('  <h2>講座の公式サイト</h2>\n  <p>対象の講座があることを公式サイトで確かめたものです。順位ではありません。</p>\n  <div class="g-cards">' + ''.join(
            f'<a class="g-card" href="{u}" rel="noopener" target="_blank"><div><b>{n}</b><span>{d}</span></div></a>' for n, d, u in p['links']) + '</div>')
    m.append('  <h2>問題演習に使えるアプリ</h2>\n  <p>St.Arkid が開発したアプリです。無料で始められます。広告や有料プランの有無は、各アプリのページで確かめてください。</p>\n  <div class="g-cards">' + ''.join(
        f'<a class="g-card" href="/apps/{a}/"><img src="/apps/{a}/icon.webp" width="56" height="56" alt="" loading="lazy"><div><b>{APPS[a][0]}</b><span>{APPS[a][1]}</span></div></a>' for a in p['apps']) + '</div>')
    m.append('  <h2>よくある質問</h2>'); m += [f'  <details><summary>{q}</summary><p>{a}</p></details>' for q, a in p['faq']]
    if p.get('src'):
        m.append('  <h2>参考にした公式情報</h2>\n  <ul class="g-src">' + ''.join(f'<li><a href="{u}" rel="noopener" target="_blank">{n}</a></li>' for n, u in p['src']) + '</ul>')
    arts = [a for a in ARTICLES if a['group'] in FIELD_GROUPS[slug] or a['slug'] in FIELD_EXTRA.get(slug, ())]
    if arts:
        m.append('  <h2>くわしい解説記事</h2>\n  <ul>' + ''.join(f'<li><a href="/apps/guide/{a["slug"]}/">{a["title"]}</a></li>' for a in arts) + '</ul>')
    m.append('  <h2>ほかの分野</h2>\n  <ul>' + ''.join(f'<li><a href="/apps/guide/{s}/">{q["title"]}</a></li>' for s, q in PAGES.items() if s != slug) + '</ul>')
    graph = [{'@type': 'Article', 'headline': p['title'], 'description': p['desc'], 'url': url, 'inLanguage': 'ja', 'datePublished': '2026-12-24', 'dateModified': UPDATED,
              'image': 'https://st.arkid.jp/ogp.png', 'author': {'@id': 'https://st.arkid.jp/#organization'},
              'publisher': {'@type': 'Organization', '@id': 'https://st.arkid.jp/#organization', 'name': '株式会社St.Arkid', 'url': 'https://st.arkid.jp/'}},
             crumb_ld(TOP + [(p['title'], url)])]
    d = ROOT / 'apps/guide' / slug; d.mkdir(parents=True, exist_ok=True)
    (d / 'index.html').write_text(shell(url, p['title'], p['desc'], f'<a href="/apps/guide/">学習ガイド</a> › {p["title"]}', '\n'.join(m), graph))

desc = '資格試験、英語、看護・介護・医療事務、IT、運転免許の5分野について、試験の形式、勉強の進め方、講座やサービスの選び方をまとめた学習ガイドです。試験日程や暗記、集中のコツの解説記事もあります。'
main = '  <p class="eyebrow">Study Guide</p>\n  <h1>学習ガイド<small>分野別の勉強の進め方とサービスの選び方</small></h1>\n  <p class="lead">学習アプリを作っている St.Arkid が、試験の形式と、講座やサービスを選ぶときの見方を分野ごとにまとめました。</p>\n  <div class="g-cards">' + ''.join(
    f'<a class="g-card" href="/apps/guide/{s}/"><img src="/apps/{p["apps"][0]}/icon.webp" width="56" height="56" alt=""><div><b>{p["title"]}</b><span>{p["sub"]}</span></div></a>' for s, p in PAGES.items()) + '</div>'
for g, name in _META['groups'].items():
    arts = [a for a in ARTICLES if a['group'] == g]
    if arts:
        main += f'\n  <h2>{name}の解説記事</h2>\n  <div class="g-cards">' + ''.join(
            f'<a class="g-card" href="/apps/guide/{a["slug"]}/"><div><b>{a["title"]}</b><span>{a["sub"]}</span></div></a>' for a in arts) + '</div>'
(ROOT / 'apps/guide/index.html').write_text(shell(BASE, '学習ガイド｜分野別の勉強の進め方とサービスの選び方', desc, '学習ガイド', main,
    [{'@type': 'CollectionPage', 'name': '学習ガイド', 'description': desc, 'url': BASE, 'inLanguage': 'ja'}, crumb_ld(TOP)]))
# アプリ一覧（apps/index.html）の学習ガイドの下に、解説記事へのリンクを入れる
_S, _E = '<!-- 解説記事: scripts/gen-guides.py で生成 -->', '<!-- /解説記事 -->'
_f = ROOT / 'apps/index.html'
_h = _f.read_text()
if ARTICLES:
    _li = ''.join(f'\n      <details style="border-bottom:1px solid rgba(255,255,255,.12);padding:12px 0"><summary style="cursor:pointer;font-size:15px">{name}の解説記事</summary><ul style="margin:8px 0 0;padding-left:20px;font-size:14px;line-height:2">'
                  + ''.join(f'<li><a href="guide/{a["slug"]}/" style="color:inherit">{a["title"]}</a></li>' for a in ARTICLES if a['group'] == g) + '</ul></details>'
                  for g, name in _META['groups'].items() if any(a['group'] == g for a in ARTICLES))
    _new = f'{_S}\n    <div style="margin-top:24px">{_li}\n    </div>\n    {_E}'
    if _S in _h:
        _h = re.sub(re.escape(_S) + '.*?' + re.escape(_E), lambda _: _new, _h, flags=re.S)
    else:
        _i = _h.index('</div>', _h.rindex('href="guide/menkyo/"')) + len('</div>')
        _h = _h[:_i] + '\n    ' + _new + _h[_i:]
    _f.write_text(_h)
print(len(PAGES) + 1, 'guide pages')
