#!/usr/bin/env python3
"""화면에 쓰는 글자만 남겨 글꼴을 줄인다. 화면 문구를 바꾸면 다시 돌린다.

글꼴은 Google Fonts 의 OFL 글꼴 세 가지다. 원본 TTF 는 저장소에 넣지 않고, 없으면 Google Fonts 저장소에서 받는다.
쓰는 법: pip install fonttools brotli 한 뒤 python tools/make_fonts.py
질문과 AI의 답, 이름처럼 그때그때 달라지는 글은 기기의 기본 글꼴로 그리므로 여기에 넣지 않는다.
"""
import pathlib, subprocess, sys, urllib.request
ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / '.fonts'
OUT = ROOT / 'public' / 'fonts'
RAW = 'https://raw.githubusercontent.com/google/fonts/main/ofl/'
FILES = {'YeonSung-Regular.ttf': 'yeonsung/', 'GasoekOne-Regular.ttf': 'gasoekone/', 'GothicA1-Regular.ttf': 'gothica1/', 'GothicA1-Bold.ttf': 'gothica1/'}
SRC.mkdir(parents=True, exist_ok=True); OUT.mkdir(parents=True, exist_ok=True)
for name, folder in FILES.items():
    if not (SRC / name).exists():
        urllib.request.urlretrieve(RAW + folder + name, SRC / name)
texts = (ROOT / 'tools' / 'template.html').read_text(encoding='utf8') + (ROOT / 'public' / 'app.js').read_text(encoding='utf8') + (ROOT / 'tools' / 'build_pages.py').read_text(encoding='utf8') + (ROOT / 'public' / '404.html').read_text(encoding='utf8')
ascii_ = ''.join(chr(c) for c in range(0x20, 0x7f))
ui = set(ch for ch in texts if ord(ch) > 0x7f and not ch.isspace()) | set(ascii_) | set('·…')
brush = set('후불면이름만남습니다은기그시른질문에도어보길을잃었 ')
bag = set('표시사항자0123456789, ')
jobs = [('YeonSung-Regular.ttf', 'hoo-brush.woff2', brush), ('GasoekOne-Regular.ttf', 'hoo-bag.woff2', bag),
        ('GothicA1-Regular.ttf', 'hoo-label-400.woff2', ui), ('GothicA1-Bold.ttf', 'hoo-label-700.woff2', ui)]
for src, out, chars in jobs:
    subprocess.run(['pyftsubset', str(SRC / src), '--text=' + ''.join(sorted(chars)), '--flavor=woff2', f'--output-file={OUT / out}',
                    '--layout-features=*', '--no-hinting', '--desubroutinize'], check=True)
    print(out, len(chars), '글자', (OUT / out).stat().st_size, '바이트')
