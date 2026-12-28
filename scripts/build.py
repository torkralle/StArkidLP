#!/usr/bin/env python3
"""学習ガイドと解説記事をまとめて作り直し、検証する。--external で外部リンクも確認。"""
import subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
for s in ('gen-articles.py', 'gen-related.py', 'gen-sitemap.py'):  # gen-articles.py が gen-guides.py も流す
    subprocess.run([sys.executable, f'scripts/{s}'], check=True, cwd=ROOT)
sys.exit(subprocess.run([sys.executable, 'scripts/check-articles.py', *sys.argv[1:]], cwd=ROOT).returncode)
