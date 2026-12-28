#!/usr/bin/env python3
"""解説記事（apps/guide/<slug>/）を scripts/articles/*.json から作る。書き方は scripts/articles/README.md。

広告リンクは scripts/articles/_affiliate.json の <slug> → book / course / goods に
{"name": "商品名", "desc": "一言", "url": "https://…", "img": "任意"} を足して流し直すと、
「PR」の見出し・広告の断り書き・rel="sponsored" が自動で付く。空の枠は HTML コメントだけになり、画面には出ない。
使い方: python3 scripts/build.py
"""
import importlib.util, json, re
from html import escape as e
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'scripts/articles'
META = json.loads((SRC / '_meta.json').read_text())
AFF = json.loads((SRC / '_affiliate.json').read_text())
PUBLISHED = UPDATED = '2026-12-25'
AFF_HEAD = {'book': 'おすすめの参考書・問題集', 'course': 'おすすめの講座', 'goods': 'あわせて使いたいもの'}
# 紹介ページがまだ無いアプリ
NO_LP = {'dayvoice': {'name': 'DayVoice', 'tag': '一日の音声を録音して文字起こしするライフログアプリ',
                      'ios': 'https://apps.apple.com/jp/app/id6846430495', 'play': None, 'href': '/apps/dayvoice/support'}}

spec = importlib.util.spec_from_file_location('guides', ROOT / 'scripts/gen-guides.py')
G = importlib.util.module_from_spec(spec); spec.loader.exec_module(G)


def load_apps():
    h = (ROOT / 'apps/index.html').read_text()
    apps = dict(NO_LP)
    for t in re.findall(r'<article class="app-tile.*?</article>', h, re.S):
        slug, name = re.search(r'app-tile-name"><a href="([^"/]+)/">([^<]+)', t).groups()
        lp = (ROOT / 'apps' / slug / 'index.html').read_text()
        badge = lambda host: (re.search(r'class="store-badge[^"]*" href="(https://' + re.escape(host) + r'[^"]+)"', lp) or [None, None])[1]
        apps[slug] = {'name': name, 'tag': re.search(r'app-card-tagline">([^<]*)', t)[1], 'href': f'/apps/{slug}/',
                      'ios': badge('apps.apple.com/jp/app/'), 'play': badge('play.google.com/store/apps/details')}
    return apps


def app_card(slug, a, main):
    icon = f'<img src="/apps/{slug}/icon.webp" width="56" height="56" alt="" loading="lazy">' if (ROOT / f'apps/{slug}/icon.webp').exists() else ''
    out = f'<a class="g-card" href="{a["href"]}">{icon}<div><b>{a["name"]}</b><span>{a["tag"]}</span></div></a>'
    if main:
        s = ''
        if a['ios']: s += f'<a class="store-badge" href="{e(a["ios"])}" rel="noopener"><img src="/apps/badges/app-store.svg" width="109" height="40" alt="{a["name"]} を App Store からダウンロード"></a>'
        if a['play']: s += f'<a class="store-badge" href="{e(a["play"])}" rel="noopener"><img src="/apps/badges/google-play.png" width="135" height="40" alt="{a["name"]} を Google Play で手に入れよう"></a>'
        assert s, f'{slug}: ストアのリンクが無い'
        out += f'<div class="stores">{s}</div>'
    return out


def aff_block(slug, kind):
    items = AFF.get(slug, {}).get(kind, [])
    mark = f'AFFILIATE:{slug}:{kind}'
    if not items: return f'  <!-- {mark} 空き枠（scripts/articles/_affiliate.json に足すと出る） -->'
    cards = ''.join(f'<a class="g-card" href="{e(i["url"])}" rel="sponsored nofollow noopener" target="_blank">'
                    + (f'<img src="{e(i["img"])}" width="56" height="56" alt="" loading="lazy">' if i.get('img') else '')
                    + f'<div><b>{e(i["name"])}</b><span>{e(i.get("desc", ""))}</span></div></a>' for i in items)
    return f'  <!-- {mark} -->\n  <h2><span class="g-pr">PR</span>{AFF_HEAD[kind]}</h2>\n  <div class="g-cards">{cards}</div>\n  <!-- /{mark} -->'


def block(b):
    if b[0] == 'ol': return '  <ol>' + ''.join(f'<li>{x}</li>' for x in b[1]) + '</ol>'
    return G.block(b)


def plain(s): return re.sub(r'<[^>]+>', '', s).replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>')


def main():
    apps = load_apps()
    arts = [dict(m, **json.loads((SRC / f'{m["slug"]}.json').read_text())) for m in META['articles'] if (SRC / f'{m["slug"]}.json').exists()]
    for a in arts:
        slug, url = a['slug'], f'{G.BASE}{a["slug"]}/'
        kinds = list(AFF.get(slug, {}))
        has_ad = any(AFF[slug][k] for k in kinds)
        m = [f'  <p class="eyebrow">{META["groups"][a["group"]]}</p>', f'  <h1>{a["title"]}<small>{a["sub"]}</small></h1>', f'  <p class="lead">{a["lead"]}</p>',
             '  <p class="notice">' + ('このページには広告（アフィリエイトリンク）を含みます。広告には「PR」と表示しています。' if has_ad else 'このページに他社の広告リンクはありません。')
             + f'紹介しているアプリは、このサイトを運営する St.Arkid が開発したものです。<br>更新日: {UPDATED}。日程・料金・制度は変わることがあります。申し込む前に公式サイトで確かめてください。</p>',
             '  <h2>この記事の要点</h2>', block(['ul', a['points']])]
        cut = max(1, len(a['body']) // 2)
        for i, s in enumerate(a['body']):
            m.append(f'  <h2>{s["h"]}</h2>'); m += [block(b) for b in s['blocks']]
            if i == cut - 1 and kinds: m.append(aff_block(slug, kinds[0]))
        c = a['compare']
        m += [f'  <h2>{c["h"]}</h2>', f'  <p>{c["intro"]}</p>', block(['table', c['head'], c['rows']])]
        m.append('  <h2>この記事に関係する St.Arkid のアプリ</h2>\n  <p>広告や有料プランの有無は、各アプリのページで確かめてください。</p>\n  <div class="g-cards">'
                 + ''.join(app_card(x, apps[x], i == 0) for i, x in enumerate(a['apps'])) + '</div>')
        m += [aff_block(slug, k) for k in kinds[1:]]
        m.append('  <h2>よくある質問</h2>'); m += [f'  <details><summary>{q}</summary><p>{x}</p></details>' for q, x in a['faq']]
        if a.get('src'):
            m.append('  <h2>参考にした情報</h2>\n  <ul class="g-src">' + ''.join(f'<li><a href="{e(u, quote=True)}" rel="noopener" target="_blank">{n}</a></li>' for n, u in a['src']) + '</ul>')
        same_app = [b for b in arts if b is not a and set(b['apps']) & set(a['apps'])]
        same = [b for b in arts if b is not a and b['group'] == a['group'] and b not in same_app]
        i = next((k for k, b in enumerate(same) if arts.index(b) > arts.index(a)), 0)
        rel = (same_app + same[i:] + same[:i])[:6]
        m.append('  <h2>あわせて読みたい記事</h2>\n  <ul>' + ''.join(f'<li><a href="/apps/guide/{b["slug"]}/">{b["title"]}</a></li>' for b in rel)
                 + '<li><a href="/apps/guide/">学習ガイドの一覧</a></li></ul>')
        graph = [{'@type': 'Article', 'headline': plain(a['title']), 'description': a['desc'], 'url': url, 'mainEntityOfPage': url, 'inLanguage': 'ja',
                  'datePublished': PUBLISHED, 'dateModified': UPDATED, 'image': 'https://st.arkid.jp/ogp.png',
                  'author': {'@type': 'Organization', '@id': 'https://st.arkid.jp/#organization', 'name': '株式会社St.Arkid', 'url': 'https://st.arkid.jp/'},
                  'publisher': {'@id': 'https://st.arkid.jp/#organization'}},
                 {'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': plain(q), 'acceptedAnswer': {'@type': 'Answer', 'text': plain(x)}} for q, x in a['faq']]},
                 G.crumb_ld(G.TOP + [(plain(a['title']), url)])]
        d = ROOT / 'apps/guide' / slug; d.mkdir(parents=True, exist_ok=True)
        html = G.shell(url, plain(a['title']), a['desc'], f'<a href="/apps/guide/">学習ガイド</a> › {a["title"]}', '\n'.join(m), graph)
        (d / 'index.html').write_text(html.replace('scripts/gen-guides.py で生成', f'scripts/articles/{slug}.json から scripts/gen-articles.py で生成'))
    print(len(arts), 'articles')


main()
