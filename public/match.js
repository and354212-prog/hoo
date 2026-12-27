// 이름을 답 글 한 줄에서 찾는다.
// GenRank.com 이 붙인 이름은 답에 쓰인 말과 띄어쓰기나 기호, 낱말 한두 개가 다를 때가 많아서 세 단계로 찾는다.
//   글자 그대로 → 띄어쓰기와 기호를 무시하고 → 이름의 낱말이 차례로 이어진 자리

const SKIP = /[\s()[\]{}~,·\-_/+*'"“”‘’.:;!?]/;
const SPLIT = /[\s()[\]{}~,·/+*'"“”‘’:;]+/;

function squeeze(line) {
  let out = ''; const at = [];
  for (let i = 0; i < line.length; i++) {
    if (SKIP.test(line[i])) continue;
    out += line[i].toLowerCase(); at.push(i);
  }
  return { out, at };
}

// 괄호가 열린 채 끝나면 닫는 괄호까지 넣는다
function close(line, s, e) {
  const span = line.slice(s, e);
  if ((span.match(/\(/g) || []).length > (span.match(/\)/g) || []).length && line[e] === ')') return e + 1;
  return e;
}

// 모델 번호처럼 글자와 숫자가 섞인 낱말, 또는 세 글자 넘는 영문 낱말은 그 이름을 가리키는 표지로 본다
// 150w, 14형, 13인치처럼 숫자에 단위가 붙은 말은 제품마다 흔해서 표지로 치지 않는다
const isUnit = (t) => /^\d+(\.\d+)?(w|v|a|k|l|g|kg|mm|cm|ml|hz|ah|mah|gb|tb|형|인치|평|등|구|원|만원|급|세대|시간)$/.test(t);
const isCode = (t) => !isUnit(t) && ((/\d/.test(t) && /[a-z가-힣]/.test(t) && t.length >= 3) || /^[a-z][a-z0-9-]{3,}$/.test(t));
const edge = (low, i) => i < 0 || i >= low.length || !/[a-z0-9]/.test(low[i]);

function tokenRun(line, low, name) {
  const toks = name.toLowerCase().split(SPLIT).filter(Boolean);
  const found = [];
  if (toks.length >= 2) {
    const need = Math.max(2, Math.ceil(toks.length * 0.6));
    // 첫 낱말이나 표지 낱말에서 시작해, 뒤 낱말들이 차례로 가까이 이어지는 자리를 찾는다
    toks.forEach((start, k0) => {
      if (start.length < 2 || (k0 > 0 && !isCode(start))) return;
      let from = 0, a;
      while ((a = low.indexOf(start, from)) !== -1) {
        let end = a + start.length, hit = 1;
        for (let k = k0 + 1; k < toks.length; k++) {
          const j = low.indexOf(toks[k], end);
          // 한 글자짜리 낱말은 바로 붙어 있을 때만 친다. 더, 등 같은 흔한 말에 걸리지 않게 한다
          const reach = toks[k].length === 1 && !/\d/.test(toks[k]) ? 1 : 12;
          if (j !== -1 && j - end <= reach) { end = j + toks[k].length; hit++; }
        }
        if (hit >= need) found.push({ s: a, e: close(line, a, end), hit });
        from = a + start.length;
      }
    });
  }
  if (found.length) { const best = Math.max(...found.map((f) => f.hit)); return found.filter((f) => f.hit === best); }
  // 그래도 없으면 모델 번호 하나만이라도 남긴다
  for (const t of toks) {
    if (isUnit(t) || !(/\d/.test(t) && /[a-z]/.test(t) && t.length >= 3)) continue;
    let from = 0, a;
    while ((a = low.indexOf(t, from)) !== -1) {
      if (edge(low, a - 1) && edge(low, a + t.length)) found.push({ s: a, e: a + t.length });
      from = a + t.length;
    }
    if (found.length) break;
  }
  return found;
}

/** 한 줄에서 이름들이 있는 자리를 겹치지 않게 돌려준다. names 는 긴 이름부터 넣는다. */
export function locate(line, names) {
  const marks = [], low = line.toLowerCase(), sq = squeeze(line);
  const free = (s, e) => !marks.some((m) => s < m.e && e > m.s);
  const put = (s, e, name) => { if (e > s && free(s, e)) marks.push({ s, e, t: 'nm', name }); };
  const exact = new Set();
  for (const n of names) {
    const key = n.toLowerCase();
    let i = 0;
    while (key && (i = low.indexOf(key, i)) !== -1) { put(i, i + n.length, n); exact.add(n); i += n.length; }
  }
  for (const n of names) {
    if (exact.has(n)) continue;
    const key = squeeze(n).out;
    let hit = false, i = 0;
    while (key.length >= 2 && (i = sq.out.indexOf(key, i)) !== -1) {
      const s = sq.at[i], e = close(line, s, sq.at[i + key.length - 1] + 1);
      put(s, e, n); hit = true; i += key.length;
    }
    if (!hit) for (const m of tokenRun(line, low, n)) put(m.s, m.e, n);
  }
  return marks;
}
