#!/usr/bin/env python3
"""/en/ の検査: HTML の構文・題名と説明・見出し・JSON-LD・hreflang・sitemap・内部リンク・外部リンク。
使い方: python3 scripts/check-en.py [--offline] （問題があれば終了コード 1）"""
import json, re, sys, urllib.request, urllib.error
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
BASE = 'https://st.arkid.jp/'
VOID = {'meta', 'link', 'img', 'br', 'hr', 'input', 'source', 'wbr'}
errs, warns, ext, seen = [], [], {}, {}


class P(HTMLParser):
    def __init__(s):
        super().__init__(); s.stack = []; s.bad = []; s.links = []; s.ids = set(); s.h = []; s.alt = {}; s.canon = None; s.meta = {}; s.text = []
    def handle_starttag(s, t, a):
        a = dict(a)
        if t not in VOID: s.stack.append(t)
        if t == 'p' and 'p' in s.stack[:-1]: s.bad.append('nested <p>')
        if t in ('ul', 'ol', 'table', 'div', 'h2', 'h3') and 'p' in s.stack[:-1]: s.bad.append(f'<{t}> in <p>')
        if t == 'a' and 'a' in s.stack[:-1]: s.bad.append('nested <a>')
        if t == 'img' and 'alt' not in a: s.bad.append('img without alt')
        if 'id' in a:
            if a['id'] in s.ids: s.bad.append('duplicate id ' + a['id'])
            s.ids.add(a['id'])
        if t == 'meta': s.meta[a.get('name') or a.get('property')] = a.get('content')
        if t == 'link' and a.get('rel') == 'canonical': s.canon = a['href']
        elif t == 'link' and a.get('rel') == 'alternate': s.alt[a['hreflang']] = a['href']
        for k in ('href', 'src'):
            if k in a: s.links.append(a[k])
        if re.fullmatch('h[1-6]', t): s.h.append(int(t[1]))
    def handle_endtag(s, t):
        if not s.stack or s.stack[-1] != t: s.bad.append(f'unexpected </{t}> (open: {s.stack[-3:]})')
        if t in s.stack:
            while s.stack.pop() != t: pass
    def handle_data(s, d):
        if 'main' in s.stack: s.text.append(d)
        if s.stack and s.stack[-1] == 'title': s.meta['title'] = d


def local(u):
    p = u.split('#')[0].split('?')[0].lstrip('/')
    f = ROOT / p
    return f.is_file() or (f / 'index.html').is_file() or (ROOT / (p + '.html')).is_file()


pages = sorted((ROOT / 'en').rglob('index.html'))
for f in pages:
    rel = str(f.parent.relative_to(ROOT)) + '/'
    src = f.read_text(); p = P(); p.feed(src); p.close()
    bad = lambda m: errs.append(f'{rel}: {m}')
    for b in p.bad + ([f'unclosed {p.stack}'] if p.stack else []): bad(b)
    if p.h.count(1) != 1: bad('h1 count')
    if any(b - a > 1 for a, b in zip(p.h, p.h[1:])): bad(f'heading jump {p.h}')
    if p.canon != BASE + rel or p.alt.get('en') != p.canon or p.alt.get('x-default') != p.canon: bad('canonical/hreflang')
    for k, lo, hi in (('title', 25, 65), ('description', 90, 165)):
        v = p.meta.get(k) or ''
        if not lo <= len(v) <= hi: bad(f'{k} length {len(v)}')
        if v in seen: bad(f'{k} duplicates {seen[v]}')
        seen[v] = rel
    for m in re.findall(r'<script type="application/ld\+json">(.*?)</script>', src, re.S):
        types = [g['@type'] for g in json.loads(m)['@graph']]
        if rel != 'en/' and 'BreadcrumbList' not in types: bad('no breadcrumb')
        if rel.count('/') > 2 and 'FAQPage' not in types: bad('no FAQPage')
    words = len(' '.join(p.text).split())
    if rel.count('/') > 2 and words < 600: warns.append(f'{rel}: {words} words')
    if re.search(r'[\u3040-\u30ff\u4e00-\u9fff]', ' '.join(p.text)): warns.append(f'{rel}: Japanese text in body')
    for u in set(p.links) | set(p.alt.values()):
        if u.startswith(BASE): u = '/' + u[len(BASE):]
        if u.startswith('/'):
            if not local(u): bad('broken link ' + u)
        elif u.startswith('#'):
            if u[1:] not in p.ids: bad('broken anchor ' + u)
        elif u.startswith('https://'): ext.setdefault(u, rel)
        else: bad('odd link ' + u)
ns = {'s': 'http://www.sitemaps.org/schemas/sitemap/0.9'}
locs = {x.text for x in ET.parse(ROOT / 'sitemap-en.xml').findall('.//s:loc', ns)}
for f in pages:
    if BASE + str(f.parent.relative_to(ROOT)) + '/' not in locs: errs.append(f'{f} not in sitemap')


def fetch(u):
    req = urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140 Safari/537.36', 'Accept-Language': 'en'})
    try:
        with urllib.request.urlopen(req, timeout=15) as r: return u, r.status
    except urllib.error.HTTPError as x: return u, x.code
    except Exception as x: return u, repr(x)


if '--offline' not in sys.argv:
    with ThreadPoolExecutor(8) as ex:
        for u, c in ex.map(fetch, ext):
            if c == 404 and fetch('/'.join(u.split('/')[:3]) + '/')[1] == 404:
                warns.append(f'{ext[u]}: host answers 404 to bots even for its home page, check by hand {u}')
            elif c in (404, 410): errs.append(f'{ext[u]}: {c} {u}')
            elif c != 200: warns.append(f'{ext[u]}: could not confirm ({c}) {u}')
print(f'{len(pages)} pages, {len(ext)} external links, {len(errs)} errors, {len(warns)} warnings')
for x in errs: print('ERROR', x)
for x in warns: print('WARN', x)
sys.exit(bool(errs))
