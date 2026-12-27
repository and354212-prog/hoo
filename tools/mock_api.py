#!/usr/bin/env python3
"""키 없이 받기와 만들기를 시험해 보는 가짜 GenRank API.

응답 꼴은 https://www.genrank.com/api/v2/docs.md 에 적힌 것을 따랐고, 내용은 모두 지어낸 것이다.
쓰는 법:
  python tools/mock_api.py 8791 &
  GENRANK_API_BASE=http://127.0.0.1:8791 GENRANK_API_KEY=test GENRANK_GAP_SECONDS=0 python tools/fetch_genrank.py
가짜 주소로 받은 자료는 견본으로 표시되어 화면에 지어낸 견본 답이라고 나온다.
"""
import json, sys, urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer

MODELS = [{'model_id': f'mock/model-{i}', 'name': n, 'provider': 'mock', 'weight': 1, 'web_search': True, 'collection': 'direct'}
          for i, n in enumerate(['견본 검색 AI 브리핑', '견본 Overview', '견본 챗 가', '견본 챗 나', '견본 챗 다', '견본 챗 라'])]
ENTS = [('e1', 'sodambit', '소담빛 L2'), ('e2', 'hanul', '한울 와이드 800'), ('e3', 'monore', '모노레 클램프'), ('e4', 'byeolsol', 'Byeolsol Study Pro'), ('e5', 'ongyeol', '온결 아이케어')]
TEXTS = [
    '## 눈이 편한 스탠드 추천\n\n공부용 스탠드는 **플리커 프리** 여부를 먼저 보세요.\n\n1. **소담빛 L2** - 면광원, 5단계 밝기, 49,000원\n2. **한울 와이드 800** - 800mm 헤드, Ra 95\n3. **모노레 클램프** - 좁은 책상에 맞고 35,000원대입니다.\n\n| 제품 | 가격 |\n|---|---|\n| 소담빛 L2 | 49,000원 |\n| 한울 와이드 800 | 79,000원 |\n\n자세한 내용은 [제조사 안내](https://example.com/a(b))를 확인하세요.',
    '많이 찾는 제품은 소담빛 L2와 한울 와이드 800입니다. 소담빛 L2는 49,000원 정도입니다.',
    '조건을 먼저 보시길 권합니다.\n\n- 소담빛 L2: 무난한 선택입니다.\n- byeolsol study pro: 자동 밝기 조절, 129,000원.\n\n> 방 조명과 함께 쓰세요.',
    '스탠드를 고를 때는 깜빡임, 눈부심, 밝기를 차례로 보시면 됩니다. 어떤 제품이 맞는지는 책상 크기와 예산에 따라 달라집니다.',
    '* 소담빛 L2\n* 한울 와이드 800\n* 모노레 클램프\n* 온결 아이케어 29,900원',
    '',
]
SAID = [[0, 1, 2], [0, 1], [0, 3], [], [0, 1, 2, 4], [0]]
calls = [0]


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def send(self, code, body):
        raw = json.dumps(body, ensure_ascii=False).encode('utf8')
        self.send_response(code); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(raw))); self.end_headers(); self.wfile.write(raw)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path); q = urllib.parse.parse_qs(u.query); calls[0] += 1
        if self.headers.get('Authorization') != 'Bearer test':
            return self.send(401, {'error': 'bad key', 'code': 'UNAUTHORIZED'})
        if q.get('language') != ['ko']:
            return self.send(400, {'error': 'language required', 'code': 'BAD_REQUEST'})
        if calls[0] == 3:
            return self.send(429, {'error': 'slow down', 'code': 'RATE_LIMITED', 'retry_after_seconds': 1})
        parts = u.path.strip('/').split('/')
        if len(parts) == 3 and parts[0] == 'categories' and parts[2] == 'questions':
            key = parts[1]
            if key.endswith('instant'):
                return self.send(404, {'error': 'no such category', 'code': 'NOT_FOUND'})
            qs = [{'id': f'{key}-{i}', 'slug': f'{key}-q{i}', 'text': f'{key} 견본 질문 {i} 추천해 줘', 'status': 'active', 'retired_at': None, 'replaced_by': None,
                   'region_id': None, 'rank': {'score': s}, 'gate': {'published': s > 10}} for i, s in enumerate([30, 80, 5, 60])]
            qs.append({'id': 'r', 'slug': f'{key}-regional', 'text': '지역 질문', 'region_id': 'seoul', 'rank': {'score': 99}, 'gate': {'published': True}})
            qs.append({'id': 'x', 'slug': f'{key}-retired', 'text': '끝난 질문', 'retired_at': '2026-11-01', 'rank': {'score': 99}, 'gate': {'published': True}})
            return self.send(200, {'category': {'key': key, 'name_ko': f'견본 분류 {key.split("-")[-1]}'}, 'questions': qs, 'total': len(qs)})
        if len(parts) == 3 and parts[0] == 'questions' and parts[2] == 'results':
            slug = parts[1]
            if slug.endswith('audio-q3'):
                return self.send(404, {'error': 'week not measured', 'code': 'WEEK_NOT_MEASURED'})
            responses = [{'model_id': m['model_id'], 'week_start': '2026-12-20', 'response_text': TEXTS[i], 'status': 'completed',
                          'entities': [{'id': ENTS[k][0], 'slug': ENTS[k][1], 'name': ENTS[k][2], 'rank': r + 1, 'role': 'recommended'} for r, k in enumerate(SAID[i])],
                          'citations': [{'url': 'https://example.com', 'domain': 'example.com', 'title': '견본', 'type': 'blog'}]} for i, m in enumerate(MODELS)]
            return self.send(200, {'question': {'id': slug, 'slug': slug, 'text': f'{slug} 견본 질문', 'status': 'active', 'categories': []}, 'week_start': '2026-12-20',
                                   'methodology_version': 'mock', 'models': MODELS, 'responses': responses, 'entities': [{'id': e[0], 'slug': e[1], 'name': e[2]} for e in ENTS]})
        self.send(404, {'error': 'no route', 'code': 'NOT_FOUND'})


if __name__ == '__main__':
    HTTPServer(('127.0.0.1', int(sys.argv[1]) if len(sys.argv) > 1 else 8791), H).serve_forever()
