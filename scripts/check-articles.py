#!/usr/bin/env python3
"""記事の検証: 内容の決まり・HTML のタグの対応・JSON-LD・内部リンク・サイトマップ。--external で外部リンクも見る。
使い方: python3 scripts/check-articles.py [--external] [slug ...]
"""
import datetime, json, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse, unquote

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'scripts/articles'
only = [a for a in sys.argv[1:] if not a.startswith('--')]
meta = json.loads((SRC / '_meta.json').read_text())['articles']
VOID = set('area base br col embed hr img input link meta source track wbr'.split())
BAD = ['いかがでしたか', '徹底解説', 'ではないでしょうか', '重要なのは', '必ず合格', 'No.1', '絶対に合格', 'TODO', '最安']
errs, warns, ext = [], [], {}
plain = lambda s: re.sub(r'<[^>]+>', '', s)


def strings(x):
    if isinstance(x, str): yield x
    elif isinstance(x, list):
        for y in x: yield from strings(y)
    elif isinstance(x, dict):
        for y in x.values(): yield from strings(y)


class P(HTMLParser):
    def __init__(s, f): super().__init__(); s.f, s.st, s.links, s.ids, s.h1 = f, [], [], [], 0
    def handle_starttag(s, t, a):
        a = dict(a)
        if t == 'h1': s.h1 += 1
        if 'id' in a: s.ids.append(a['id'])
        if t == 'img' and 'alt' not in a: errs.append(f'{s.f}: alt の無い img')
        for k in ('href', 'src'):
            if a.get(k): s.links.append(a[k])
        if t not in VOID: s.st.append(t)
    def handle_startendtag(s, t, a): s.handle_starttag(t, a); (t not in VOID) and s.st.pop()
    def handle_endtag(s, t):
        if t in VOID: return
        if not s.st or s.st[-1] != t: errs.append(f'{s.f}:{s.getpos()[0]} タグの対応が合わない </{t}>（開いているのは {s.st[-1:]}）')
        if t in s.st:
            while s.st.pop() != t: pass


def check_json(slug):
    f = SRC / f'{slug}.json'
    if not f.exists(): errs.append(f'{slug}: JSON が無い'); return
    try: a = json.loads(f.read_text())
    except ValueError as x: errs.append(f'{slug}: JSON が壊れている {x}'); return
    miss = {'title', 'sub', 'desc', 'lead', 'points', 'body', 'compare', 'faq', 'src', 'unverified'} - set(a)
    if miss: errs.append(f'{slug}: 足りない項目 {miss}'); return
    n = len(''.join(plain(x) for x in strings([[s['h'], [b[1:] for b in s['blocks']]] for s in a['body']] + [a['compare'], a['faq']])))
    if not 1700 <= n <= 4200: errs.append(f'{slug}: 本文 {n} 字（1,700〜4,200）')
    if not 20 <= len(a['title']) <= 45: errs.append(f'{slug}: title {len(a["title"])} 字')
    if not 60 <= len(a['desc']) <= 140: errs.append(f'{slug}: desc {len(a["desc"])} 字')
    if not 3 <= len(a['faq']) <= 6: errs.append(f'{slug}: faq {len(a["faq"])} 個')
    if not a['src']: warns.append(f'{slug}: src が空')
    for s in a['body']:
        for b in s['blocks']:
            if b[0] not in ('p', 'ul', 'ol', 'table'): errs.append(f'{slug}: 知らないブロック {b[0]}')
            if b[0] == 'table' and any(len(r) != len(b[1]) for r in b[2]): errs.append(f'{slug}: 表の列数「{s["h"]}」')
    if any(len(r) != len(a['compare']['head']) for r in a['compare']['rows']): errs.append(f'{slug}: 比較表の列数')
    for x in strings({k: v for k, v in a.items() if k not in ('src', 'unverified')}):
        for w in BAD:
            if w in x: errs.append(f'{slug}: 使わない言葉「{w}」')
        for y, mo, d, w in re.findall(r'(20\d\d)年(\d+)月(\d+)日（([月火水木金土日])）', x):
            if '月火水木金土日'[datetime.date(int(y), int(mo), int(d)).weekday()] != w: errs.append(f'{slug}: 曜日が違う {y}年{mo}月{d}日（{w}）')
        for t in re.findall(r'<[^>]*>', x):
            if not re.fullmatch(r'</?b>|</a>|<a href="https?://[^"]+">', t): errs.append(f'{slug}: 使えないタグ {t}')
        if re.search(r'&(?!amp;|lt;|gt;)|<(?![/ab])', x): errs.append(f'{slug}: エスケープされていない & か <: {x[:40]}')
    return a


def target(path):
    p = ROOT / unquote(path).lstrip('/')
    return any(c.is_file() for c in (p, p / 'index.html', Path(str(p) + '.html')))


def check_html(f):
    rel = str(f.relative_to(ROOT)); s = f.read_text(); p = P(rel); p.feed(s); p.close()
    if p.st: errs.append(f'{rel}: 閉じていないタグ {p.st}')
    if p.h1 != 1: errs.append(f'{rel}: h1 が {p.h1} 個')
    if len(p.ids) != len(set(p.ids)): errs.append(f'{rel}: id の重複')
    base = 'https://st.arkid.jp/' + rel.removesuffix('index.html')
    for l in p.links:
        if l.startswith(('mailto:', 'tel:', 'data:', 'javascript:', '#')): continue
        u = urlparse(urljoin(base, l))
        if u.netloc == 'st.arkid.jp':
            if not target(u.path): errs.append(f'{rel}: リンク切れ {l}')
        else: ext.setdefault(u._replace(fragment='').geturl(), rel)
    lds = [json.loads(x) for x in re.findall(r'<script type="application/ld\+json">(.*?)</script>', s, re.S)]
    return s, [n for d in lds for n in d.get('@graph', [d])], base


def curl(u):
    r = subprocess.run(['curl', '-sL', '-m', '15', '-o', '/dev/null', '-w', '%{http_code}', '-A', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140 Safari/537.36', u], capture_output=True, text=True)
    return u, r.stdout


slugs = only or [m['slug'] for m in meta]
data = {s: check_json(s) for s in slugs}
if not only:
    titles, descs = {}, {}
    sm = (ROOT / 'sitemap.xml').read_text()
    pages = [ROOT / 'apps/guide' / s / 'index.html' for s in slugs]
    for s, f in zip(slugs, pages):
        if not f.exists(): errs.append(f'{s}: HTML が無い'); continue
        h, ld, base = check_html(f)
        types = [n['@type'] for n in ld]
        for t in ('Article', 'FAQPage', 'BreadcrumbList'):
            if t not in types: errs.append(f'{s}: JSON-LD に {t} が無い')
        if f'<loc>{base}</loc>' not in sm: errs.append(f'{s}: サイトマップに無い')
        if f'<link rel="canonical" href="{base}">' not in h: errs.append(f'{s}: canonical')
        if 'store-badge' not in h.split('<main>')[1]: errs.append(f'{s}: ストアのボタンが無い')
        if f'AFFILIATE:{s}:' not in h: errs.append(f'{s}: 広告枠が無い')
        for d, k in ((titles, data[s]['title']), (descs, data[s]['desc'])):
            if k in d: errs.append(f'{s}: {d[k]} と title/desc が同じ')
            d[k] = s
    art = set(pages)
    others = [f for f in [*ROOT.glob('apps/*/index.html'), *ROOT.glob('apps/guide/*/index.html'), ROOT / 'apps/index.html'] if f not in art]
    for f in others: check_html(f)
    for u in re.findall(r'<loc>https://st\.arkid\.jp(/[^<]*)</loc>', sm):
        if not target(u): errs.append(f'sitemap: ファイルが無い {u}')
    print(f'{len(pages)} 記事・既存 {len(others)} ページを検査')
    if '--external' in sys.argv:
        for u in ('https://fonts.googleapis.com', 'https://fonts.gstatic.com'): ext.pop(u, None)  # preconnect の指定先。ページではない
        with ThreadPoolExecutor(12) as ex: res = list(ex.map(curl, ext))
        for u, c in res:
            if c in ('404', '410'): errs.append(f'外部リンク切れ {c} {u}（{ext[u]}）')
            elif not c.startswith('2'): warns.append(f'外部リンク要確認 {c} {u}（{ext[u]}）')
        print(len(res), '件の外部リンクを確認')
for w in warns: print('注意', w)
for x in errs: print('NG', x)
print('合格' if not errs else f'{len(errs)} 件の NG'); sys.exit(bool(errs))
