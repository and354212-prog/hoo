#!/usr/bin/env python3
"""GenRank.com API에서 질문 몇 개의 이번 주 답을 받아 public/data 에 적는다.

API 키는 환경 변수 GENRANK_API_KEY 로만 받는다. 저장소와 화면, 로그 어디에도 적지 않는다.
쓰는 경로는 두 가지다.
  GET /categories/{key}/questions   분류마다 질문 목록을 받아 두 개씩 고른다. 처음 한 번만 부른다.
  GET /questions/{slug}/results     고른 질문마다 AI 여섯 곳의 답과 답에 나온 이름을 받는다.
키 하나로 1분에 10번, 하루 100번까지 부를 수 있어서 한 번 부를 때마다 6.5초를 쉰다.
"""
import datetime, json, os, pathlib, shutil, sys, tempfile, time, urllib.error, urllib.parse, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / 'public' / 'data'
CFG = json.loads((ROOT / 'tools' / 'config.json').read_text(encoding='utf8'))
BASE = os.environ.get('GENRANK_API_BASE', 'https://www.genrank.com/api/v2').rstrip('/')
KEY = os.environ.get('GENRANK_API_KEY', '').strip()
GAP = float(os.environ.get('GENRANK_GAP_SECONDS', '6.5'))
SITE = 'https://www.genrank.com/ko-kr'
REAL = urllib.parse.urlparse(BASE).hostname == 'www.genrank.com'   # 시험용 가짜 주소로 받은 자료는 견본으로 표시한다
_last = [0.0]


class Stop(Exception):
    """더 불러도 소용없는 경우: 키가 틀렸거나 하루 한도를 다 썼다."""


class Missing(Exception):
    """그 질문이나 분류가 없거나 이번 주에 재지 않았다."""


def get(path, **params):
    params['language'] = 'ko'
    url = f'{BASE}{path}?{urllib.parse.urlencode(params)}'
    for attempt in range(4):
        wait = GAP - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        req = urllib.request.Request(url, headers={'Authorization': f'Bearer {KEY}', 'Accept': 'application/json', 'User-Agent': 'hoo (+' + CFG['repo_url'] + ')'})
        try:
            with urllib.request.urlopen(req, timeout=60) as res:
                return json.loads(res.read().decode('utf8'))
        except urllib.error.HTTPError as e:
            try:
                body = json.loads(e.read().decode('utf8'))
            except Exception:
                body = {}
            code = body.get('code') or str(e.code)
            if e.code == 404:
                raise Missing(f'{path}: {code}')
            if e.code == 429 and code == 'RATE_LIMITED' and attempt < 3:
                pause = min(90, float(body.get('retry_after_seconds') or e.headers.get('Retry-After') or 30)) + 1
                print(f'  잠시 쉽니다 {pause:.0f}초 (1분 한도)')
                time.sleep(pause)
                continue
            if e.code in (401, 403) or code == 'QUOTA_EXCEEDED':
                raise Stop(f'{path}: {e.code} {code}')
            if attempt < 3:
                time.sleep(5 * (attempt + 1))
                continue
            raise Stop(f'{path}: {e.code} {code}')
        except (urllib.error.URLError, TimeoutError) as e:
            if attempt < 3:
                time.sleep(5 * (attempt + 1))
                continue
            raise Stop(f'{path}: 연결 실패 {type(e).__name__}')
    raise Stop(f'{path}: 다시 불러도 실패')


def load_index():
    f = DATA / 'index.json'
    return json.loads(f.read_text(encoding='utf8')) if f.exists() else None


def pick_questions():
    """분류마다 지금 공개된 전국 질문 가운데 순위 점수가 높은 것부터 고른다."""
    picked = []
    for key in CFG['categories']:
        try:
            r = get(f'/categories/{key}/questions', limit=100)
        except Missing as e:
            print(f'  분류를 찾지 못했습니다 {e}')
            continue
        cat = r.get('category') or {}
        name = cat.get('name_ko') or cat.get('name') or key
        rows = [q for q in r.get('questions') or [] if q.get('slug') and q.get('text') and not q.get('retired_at') and not q.get('replaced_by') and not q.get('region_id')]
        rows.sort(key=lambda q: (not (q.get('gate') or {}).get('published', False), -float((q.get('rank') or {}).get('score') or 0)))
        take = rows[:CFG['per_category']]
        print(f'  {name}: 질문 {len(rows)}개 가운데 {len(take)}개를 고름')
        picked += [{'slug': q['slug'], 'category': {'key': key, 'name': name}} for q in take]
    return picked


def shape(r, category):
    """API 응답에서 화면이 쓰는 것만 남긴다."""
    q = r['question']
    models = r.get('models') or []
    order = {m.get('model_id'): i for i, m in enumerate(models)}
    label = {m.get('model_id'): m.get('name') for m in models}
    answers, seen = [], set()
    for resp in sorted(r.get('responses') or [], key=lambda x: order.get(x.get('model_id'), 99)):
        text = (resp.get('response_text') or '').strip()
        mid = resp.get('model_id')
        if not text or mid in seen:
            continue
        seen.add(mid)
        ents = [e for e in resp.get('entities') or [] if e.get('name')]
        ents.sort(key=lambda e: (e.get('rank') is None, e.get('rank') or 0))
        answers.append({'label': label.get(mid) or mid or '이름 없는 AI', 'text': text, 'ents': ents})
    tally = {}
    for a in answers:
        for e in a['ents']:
            k = e.get('id') or e.get('slug') or e['name']
            t = tally.setdefault(k, {'name': e['name'], 'slug': e.get('slug'), 'said': 0, 'first': len(tally)})
            t['said'] += 1
    names = sorted(tally.values(), key=lambda t: (-t['said'], t['first']))
    return {
        'sample': not REAL,
        'week': r.get('week_start'),
        'panel': len(answers),
        'question': {'slug': q['slug'], 'text': q['text'], 'url': f"{SITE}/q/{q['slug']}" if REAL else None,
                     'category': {**category, 'url': f"{SITE}/c/{category['key']}" if REAL else None}},
        'answers': [{'label': a['label'], 'text': a['text'], 'names': list(dict.fromkeys(e['name'] for e in a['ents']))} for a in answers],
        'names': [{'name': t['name'], 'said': t['said'], 'url': f"{SITE}/e/{t['slug']}" if t['slug'] and REAL else None} for t in names],
    }


def main():
    if not KEY:
        print('GENRANK_API_KEY 가 없어 받지 않습니다. 지금 있는 자료를 그대로 씁니다.')
        return 0
    index = load_index()
    event = os.environ.get('GITHUB_EVENT_NAME', 'manual')
    if event == 'push' and index and not index.get('sample'):
        print('코드만 바뀐 푸시라 받지 않습니다. 받아 둔 자료를 그대로 씁니다.')
        return 0
    try:
        if index and not index.get('sample') and index.get('questions'):
            picked = [{'slug': q['slug'], 'category': q['category']} for q in index['questions']]
            print(f'지난번에 고른 질문 {len(picked)}개를 다시 받습니다.')
        else:
            print('분류마다 질문을 고릅니다.')
            picked = pick_questions()
        out = []
        for p in picked:
            try:
                d = shape(get(f"/questions/{p['slug']}/results"), p['category'])
            except Missing as e:
                print(f'  건너뜀 {e}')
                continue
            if not d['answers']:
                print(f"  건너뜀 {p['slug']}: 답이 없음")
                continue
            out.append(d)
            longest = max(len(a['text']) for a in d['answers'])
            print(f"  받음 {d['question']['text']} | {d['week']} 주 | 답 {d['panel']}곳 | 이름 {len(d['names'])}개 | 가장 긴 답 {longest}자")
    except Stop as e:
        print(f'멈춥니다: {e}')
        out = out if 'out' in locals() else []
    if not out:
        print('받은 질문이 없습니다. 지금 있는 자료를 건드리지 않습니다.')
        return 1
    tmp = pathlib.Path(tempfile.mkdtemp())
    (tmp / 'q').mkdir()
    for d in out:
        (tmp / 'q' / f"{d['question']['slug']}.json").write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf8')
    weeks = sorted(d['week'] for d in out if d['week'])
    (tmp / 'index.json').write_text(json.dumps({
        'sample': not REAL, 'source': 'GenRank.com', 'week': weeks[-1] if weeks else None,
        'fetched_at': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'questions': [{'slug': d['question']['slug'], 'text': d['question']['text'], 'category': {k: d['question']['category'][k] for k in ('key', 'name')},
                       'week': d['week'], 'panel': d['panel'], 'names': len(d['names'])} for d in out],
    }, ensure_ascii=False, indent=1), encoding='utf8')
    shutil.rmtree(DATA, ignore_errors=True)
    shutil.copytree(tmp, DATA)
    print(f'질문 {len(out)}개를 public/data 에 적었습니다.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
