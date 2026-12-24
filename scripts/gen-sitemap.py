#!/usr/bin/env python3
"""sitemap.xml を作り直す（中身のあるページだけ）。

載せるのは トップ・会社概要・事業ページ・アプリ一覧・各アプリの紹介ページ（apps/<名前>/index.html）・学習ガイド（apps/guide/<分野>/）だけ。
Web 版（apps/*/app/）・サポート・利用規約・プライバシー・削除案内・フィードバックは載せない
（site-worker.js の NOINDEX_PATH で noindex にしている）。アプリを足したらこれを流し直す。
使い方: python3 scripts/gen-sitemap.py
"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = 'https://st.arkid.jp'
FIXED = [('', '1.0'), ('company/', '0.9'), ('apps/', '0.8'),
         ('offshore/', '0.8'), ('carlease/', '0.8'), ('rentaldriver/', '0.8')]


def lastmod(path):
    out = subprocess.run(['git', 'log', '-1', '--format=%cs', '--', str(path)],
                         cwd=ROOT, capture_output=True, text=True).stdout.strip()
    return out or __import__('datetime').date.today().isoformat()


entries = [(p, pr, ROOT / p / 'index.html') for p, pr in FIXED]
for f in sorted((ROOT / 'apps').glob('*/index.html')):
    entries.append((f'apps/{f.parent.name}/', '0.6', f))
for f in sorted((ROOT / 'apps/guide').glob('*/index.html')):
    entries.append((f'apps/guide/{f.parent.name}/', '0.6', f))
entries.append(('apps/theater-practice', '0.6', ROOT / 'apps/theater-practice.html'))

lines = ['<?xml version="1.0" encoding="UTF-8"?>',
         '<!-- scripts/gen-sitemap.py で生成。中身のあるページだけ載せる（手で行を足さない） -->',
         '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
for p, pr, f in entries:
    assert f.exists(), f
    lines += ['  <url>', f'    <loc>{BASE}/{p}</loc>', f'    <lastmod>{lastmod(f)}</lastmod>',
              f'    <priority>{pr}</priority>', '  </url>']
lines.append('</urlset>')
(ROOT / 'sitemap.xml').write_text('\n'.join(lines) + '\n')
print(len(entries), 'URLs')
