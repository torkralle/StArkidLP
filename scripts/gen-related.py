#!/usr/bin/env python3
"""各アプリの紹介ページ（apps/<名前>/index.html）の下の方にあるアプリ間リンクを作り直す。

- 「関連するアプリ」: GROUPS の同じ分野のアプリと、対応する学習ガイド（gen-guides.py の PAGES）
- 「St.Arkid のほかのアプリ」: 残りのアプリ全部（どのアプリにも他の全ページからリンクが届くようにする）
名前と一言は apps/index.html の一覧から取る。アプリを足したら一覧に載せ、GROUPS に入れて流し直す。
使い方: python3 scripts/gen-related.py && python3 scripts/gen-sitemap.py
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GROUPS = [
    # 資格・仕事の試験
    ['takkenDrill', 'fp3Drill', 'itPassport', 'tourokuHanbaisha', 'kikenbutsuOtsu4', 'hishoKentei'],
    # 医療・看護・介護の学習
    ['igakuAnki', 'kangoKokushi', 'kaigoFukushi', 'iryoJimu', 'medical-wordbook', 'medInterview'],
    # 車・免許
    ['menkyoGakka', 'mechanic-exam', 'carquiz'],
    # 英語・単語
    ['offline-eigo', 'eitangoDrill', 'woradi', 'medical-wordbook', 'typing-run'],
    # 受験
    ['kyotecount', 'kyotsuScore', 'shoronbun', 'medInterview', 'rekishiGoro', 'study-dopagaki', 'silent-camera'],
    # 漢字・小学生の学習・知識クイズ
    ['kanjiDrill', 'nandokuKanji', 'kanji-fusion', 'kotowazaKids', 'kuku-keisan', 'todofukenKokki', 'rekishiGoro'],
    # 集中・スマホの使いすぎ対策
    ['shuchu', 'dopagaki', 'study-dopagaki', 'urge-surf', 'retro-desk', 'posture-reminder'],
    # 健康・習慣・睡眠
    ['pillLog', 'platelog', 'quitSmoke', 'anger-log', 'urge-surf', 'interval', 'posture-reminder', 'nemurimix', 'ad-alarm'],
    # お金・家のこと
    ['ai-kakeibo', 'subscription-tracker', 'wait', 'fridgeInventory', 'gomi-no-hi'],
    # 記録・記念日・贈り物
    ['one-line-diary', 'anniday', 'cardList', 'gift-draw', 'yoru-film'],
    # ゲーム
    ['toride', 'game-hitofude', 'wobble-tower', 'idle-lab', 'kanji-fusion', 'typing-run', 'futari-mahjong', 'nanikiru'],
    # みんなで遊ぶ・動画と音楽
    ['ippon-board', 'otoate', 'komemi', 'carquiz', 'gift-draw'],
    # 舞台・仕事の管理
    ['butaiura', 'daihon', 'temoto-crm', 'hareruba'],
]
# 一覧の外にあるページへのリンク（関連するアプリの末尾に足す）
EXTRA = {a: [('../theater-practice', '舞台稽古', 'ブラウザで相手役のセリフを読み上げる練習ツール')] for a in ('daihon', 'butaiura')}
MAX_RELATED = 8
START, END = '<!-- 関連アプリ: scripts/gen-related.py で生成 -->', '<!-- /関連アプリ -->'


def load_apps():
    h = (ROOT / 'apps/index.html').read_text()
    apps = {}
    for t in re.findall(r'<article class="app-tile.*?</article>', h, re.S):
        slug, name = re.search(r'app-tile-name"><a href="([^"/]+)/">([^<]+)', t).groups()
        apps[slug] = (name, re.search(r'app-card-tagline">([^<]*)', t)[1])
    return apps


def load_guides():
    """gen-guides.py を実行せずに PAGES だけ読む。"""
    src = (ROOT / 'scripts/gen-guides.py').read_text()
    out = {}
    for m in re.finditer(r"^ '(\w[\w-]*)': \{\n  'title': '([^']+)'.*?^  'apps': \[([^\]]*)\]", src, re.S | re.M):
        for a in re.findall(r"'([^']+)'", m[3]):
            out.setdefault(a, []).append((m[1], m[2]))
    return out


def load_articles():
    """解説記事（scripts/articles/）をアプリごとに集める。"""
    d = ROOT / 'scripts/articles'
    out = {}
    for m in json.loads((d / '_meta.json').read_text())['articles']:
        f = d / f'{m["slug"]}.json'
        if f.exists():
            for a in m['apps']:
                out.setdefault(a, []).append((m['slug'], json.loads(f.read_text())['title']))
    return out


def main():
    apps, guides, articles = load_apps(), load_guides(), load_articles()
    grouped = {a for g in GROUPS for a in g}
    assert grouped == set(apps), f'GROUPS と一覧の差: {grouped ^ set(apps)}'
    assert guides, 'gen-guides.py から PAGES を読めない'
    for slug in apps:
        rel = []
        for g in GROUPS:
            if slug in g:
                i = g.index(slug)
                rel += [a for a in g[i + 1:] + g[:i] if a not in rel]
        rel = rel[:MAX_RELATED]
        rest = [a for a in apps if a != slug and a not in rel]
        card = lambda a: f'    <a href="../{a}/">{apps[a][0]}<span>{apps[a][1]}</span></a>'
        out = [START, '  <h2>関連するアプリ</h2>', '  <div class="others">', *map(card, rel),
               *(f'    <a href="{u}">{n}<span>{d}</span></a>' for u, n, d in EXTRA.get(slug, [])), '  </div>']
        for g, title in guides.get(slug, []):
            out.append(f'  <p>学習ガイド: <a href="../guide/{g}/">{title}</a></p>')
        if slug in articles:
            out += ['  <h2>解説記事</h2>', '  <ul>', *(f'    <li><a href="../guide/{s}/">{t}</a></li>' for s, t in articles[slug]), '  </ul>']
        out += ['  <h2>St.Arkid のほかのアプリ</h2>', '  <div class="others">', *map(card, rest), '  </div>', '  ' + END]
        f = ROOT / 'apps' / slug / 'index.html'
        h = f.read_text()
        new, n = re.subn(re.escape(START) + '.*?' + re.escape(END), lambda _: '\n'.join(out), h, flags=re.S)
        if not n:
            new, n = re.subn(r'<h2[^>]*>[^<]*ほかのアプリ</h2>\s*<div class="others">.*?</div>', lambda _: '\n'.join(out), h, flags=re.S)
        assert n == 1, f'{slug}: 差し込む場所が {n} か所'
        f.write_text(new)
    print(len(apps), 'ページを更新')


if __name__ == '__main__':
    main()
