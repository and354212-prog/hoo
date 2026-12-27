#!/usr/bin/env python3
"""public/data 의 자료로 첫 화면과 질문마다의 페이지, sitemap.xml, robots.txt 를 만든다.

글자가 날아가는 화면은 app.js 가 그리지만, 스크립트 없이 열어도 질문과 첫 답, 출처, 다른 질문 목록이 보이게 HTML에 적어 둔다.
"""
import html, json, pathlib, re, shutil

ROOT = pathlib.Path(__file__).resolve().parent.parent
PUB = ROOT / 'public'
CFG = json.loads((ROOT / 'tools' / 'config.json').read_text(encoding='utf8'))
TPL = (ROOT / 'tools' / 'template.html').read_text(encoding='utf8')
SITE = CFG['site_url']
KO = ['영', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열']
esc = html.escape


def plain(text):
    """마크다운 기호를 걷어 낸다. app.js 의 plain 과 같은 규칙이다."""
    t = text.replace('\r', '')
    t = re.sub(r'!\[[^\]]*\]\([^)]*\)', '', t)
    t = re.sub(r'\[([^\]]+)\]\((?:[^()]|\([^)]*\))*\)', r'\1', t)
    t = re.sub(r'<br\s*/?>', '\n', t, flags=re.I)
    t = re.sub(r'^[ \t]*\|?[ \t:|-]*-{3,}[ \t:|-]*\|?[ \t]*$', '', t, flags=re.M)
    t = re.sub(r'^[ \t]*\|(.*)\|[ \t]*$', lambda m: ' · '.join(c.strip() for c in m.group(1).split('|')), t, flags=re.M)
    t = re.sub(r'^\s{0,3}#{1,6}\s+', '', t, flags=re.M)
    t = re.sub(r'^\s{0,3}>\s?', '', t, flags=re.M)
    t = re.sub(r'^[ \t]*[-*_]{3,}[ \t]*$', '', t, flags=re.M)
    t = re.sub(r'\*\*|__|`', '', t)
    t = re.sub(r'^(\s*)[*•]\s+', r'\1- ', t, flags=re.M)
    t = re.sub(r'[ \t]+\n', '\n', t)
    return re.sub(r'\n{3,}', '\n\n', t).strip()


def week_words(week):
    y, m, d = (int(x) for x in week.split('-'))
    return f'{y}년 {m}월 {d}일'


def page(d, root, index, home):
    q = d['question']; real = not d.get('sample')
    first = d['answers'][0]
    text = plain(first['text'])
    static = '\n'.join('      <p>' + '<br>'.join(esc(l) for l in block.split('\n')) + '</p>' for block in re.split(r'\n{2,}', text))
    panel = KO[d['panel']] if d['panel'] < len(KO) else str(d['panel'])
    if real:
        when = week_words(d['week'])
        m, day = d['week'].split('-')[1:]
        source_cell = f'<a id="note" class="cell" href="{esc(q["url"])}" rel="noopener">GenRank.com, {int(m)}월 {int(day)}일 주</a>'
        source_line = (f'출처 <a href="{esc(q["url"])}" rel="noopener">GenRank.com</a>. {when} 주에 AI {panel} 곳이 내놓은 답입니다. '
                       f'<a href="{esc(q["url"])}" rel="noopener">이 질문을 GenRank.com에서 보기</a>, '
                       f'<a href="{esc(q["category"]["url"])}" rel="noopener">{esc(q["category"]["name"])} 분류 보기</a>.')
        desc = f'AI {panel} 곳에 「{q["text"]}」라고 물었습니다. 긴 답에 후 불면 꾸밈말은 날아가고 이름과 숫자만 남습니다. 출처 GenRank.com, {when} 주 측정.'
    else:
        source_cell = '<span id="note" class="cell">지어낸 견본 답</span>'
        source_line = '지금 보이는 답과 이름과 숫자는 모두 지어낸 견본입니다. 실제 답은 GenRank.com API로 받아 이 자리에 출처와 잰 주를 적습니다.'
        desc = 'AI에게 추천을 물었더니 답이 너무 길 때, 휴대폰에 후 불면 꾸밈말은 날아가고 이름과 숫자만 남습니다. 지금은 견본 답으로 돌아갑니다.'
    more = ''
    if len(index['questions']) > 1:
        items = []
        for o in index['questions']:
            cur = ' aria-current="page"' if o['slug'] == q['slug'] else ''
            items.append(f'      <li><a class="sys" href="{root}q/{esc(o["slug"])}/"{cur}>{esc(o["text"])}</a> <span>{esc(o["category"]["name"])}</span></li>')
        more = '  <nav class="more" aria-labelledby="more-h">\n    <h2 id="more-h">다른 질문에도 불어 보기</h2>\n    <ul>\n' + '\n'.join(items) + '\n    </ul>\n  </nav>'
    title = '후: AI의 긴 답에 바람을 불면 이름만 남습니다' if home else f'{q["text"]} | 후: 불면 이름만 남습니다'
    fill = {
        'SLUG': esc(q['slug']), 'ROOT': root, 'SITE': SITE, 'REPO': CFG['repo_url'],
        'TITLE': esc(title), 'OG_TITLE': esc('후: 불면 이름만 남습니다' if home else q['text']), 'DESC': esc(desc),
        'CANONICAL': SITE if home else f'{SITE}q/{q["slug"]}/',
        'MARK_TAG': 'h1' if home else 'p', 'Q_TAG': 'span' if home else 'h1',
        'QUESTION': esc(q['text']), 'FIRST_LABEL': esc(first['label']), 'PANEL': str(d['panel']),
        'SOURCE_CELL': source_cell, 'SOURCE_LINE': source_line, 'STATIC_ANSWER': static, 'MORE': more,
        'WEIGHT': format(len(re.sub(r'\s', '', text)), ','),
    }
    out = TPL
    for k, v in fill.items():
        out = out.replace('{{' + k + '}}', v)
    assert '{{' not in out, re.findall(r'\{\{\w+\}\}', out)
    return out


def main():
    index = json.loads((PUB / 'data' / 'index.json').read_text(encoding='utf8'))
    data = [json.loads((PUB / 'data' / 'q' / f"{q['slug']}.json").read_text(encoding='utf8')) for q in index['questions']]
    shutil.rmtree(PUB / 'q', ignore_errors=True)
    # 첫 화면에는 여러 곳이 함께 부른 이름이 가장 많은 질문을 둔다. 더 세게 불었을 때 남는 것이 있어야 하기 때문이다
    home = max(data, key=lambda d: sum(n['said'] - 1 for n in d['names']))
    (PUB / 'index.html').write_text(page(home, '', index, True), encoding='utf8')
    urls = [SITE]
    if not index.get('sample'):
        for d in data:
            f = PUB / 'q' / d['question']['slug'] / 'index.html'
            f.parent.mkdir(parents=True)
            f.write_text(page(d, '../../', index, False), encoding='utf8')
            urls.append(f"{SITE}q/{d['question']['slug']}/")
    day = (index.get('fetched_at') or '')[:10]
    lastmod = f'<lastmod>{day}</lastmod>' if day else ''
    (PUB / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + ''.join(f'  <url><loc>{esc(u)}</loc>{lastmod}</url>\n' for u in urls) + '</urlset>\n', encoding='utf8')
    (PUB / 'robots.txt').write_text(f'User-agent: *\nAllow: /\n\nSitemap: {SITE}sitemap.xml\n', encoding='utf8')
    print(f'페이지 {len(urls)}개를 만들었습니다.', '견본 자료입니다.' if index.get('sample') else f"{index['week']} 주 자료입니다.")


if __name__ == '__main__':
    main()
