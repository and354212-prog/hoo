// 후: AI의 긴 답에 바람을 불면 꾸밈말은 날아가고 이름과 숫자만 남는다.
import { Wind } from './wind.js';

const $ = (s) => document.querySelector(s);
const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
const KO = ['영', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const count = (n) => KO[n] ?? String(n);
const comma = (n) => n.toLocaleString('ko-KR');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const HUSK = '#ecd08a', RICE = '#f6f5ec';

const UNIT = '만\\s?원|원대|원|단계|시간|개월|년|인치|퍼센트|곳|개|분|%|(?:mm|cm|kg|mAh|GB|ms|dB|ml|Hz|K|W|g|L)(?![A-Za-z])';
const NUM = new RegExp(`(?:Ra\\s?)?\\d+(?:,\\d{3})*(?:\\.\\d+)?(?:\\s?(?:${UNIT}))?`, 'g');

const grain = $('#grain'), yieldBox = $('#yield'), rows = $('#rows'), stage = $('#stage'), legend = $('#legend');
const blowBtn = $('#blow'), blowText = $('#blow-t'), hint = $('#hint'), nomic = $('#nomic');
const weightOut = $('#weight'), live = $('#live'), paste = $('#paste');
const note = $('#note'), noteHome = { text: note.textContent, href: note.getAttribute('href') };
const air = $('#air'), ctx = air.getContext('2d');
const root = document.documentElement;

const wind = new Wind();
let data = null, dict = new Map(), current = null;
let glyphs = [], parts = [];
const S = { phase: 'full', mode: 'mic', denied: false, front: 0, queue: [], qi: 0, bareAt: 0, armed: false, still: 0, energy: 0, step: 0, weight: 0, puffUntil: 0, holding: false, tapW: 0, running: false, last: 0, font: '', buzz: 0 };

/* 글을 이름, 숫자, 나머지로 가른다 */
function tokens(line, names) {
  const marks = [], low = line.toLowerCase();
  for (const n of names) {
    const key = n.toLowerCase();
    let i = 0;
    while (key && (i = low.indexOf(key, i)) !== -1) {
      if (!marks.some((m) => i < m.e && i + n.length > m.s)) marks.push({ s: i, e: i + n.length, t: 'nm', name: n });
      i += n.length;
    }
  }
  for (const m of line.matchAll(NUM)) {
    const s = m.index, e = s + m[0].length;
    if (marks.some((k) => s < k.e && e > k.s)) continue;
    // 줄 머리의 번호는 숫자로 치지 않는다
    if (/^\d+$/.test(m[0]) && line.slice(0, s).trim() === '' && /^[.)]\s/.test(line.slice(e))) continue;
    marks.push({ s, e, t: 'num' });
  }
  marks.sort((a, b) => a.s - b.s);
  const out = []; let p = 0;
  for (const m of marks) {
    if (m.s > p) out.push({ t: 'ch', text: line.slice(p, m.s) });
    out.push({ ...m, text: line.slice(m.s, m.e) });
    p = m.e;
  }
  if (p < line.length) out.push({ t: 'ch', text: line.slice(p) });
  return out;
}

/* 붙여 넣은 답에서는 굵게 쓴 말과 목록 머리말도 이름으로 본다 */
function guessNames(text) {
  const found = new Set();
  for (const m of text.matchAll(/\*\*([^*\n]{2,30})\*\*/g)) found.add(m[1].trim());
  for (const m of text.matchAll(/^\s*(?:\d+[.)]|[-•*])\s+([^:\n]{2,24}?)(?::|\s[-–—]\s|$)/gm)) found.add(m[1].replace(/\*/g, '').trim());
  return [...found].filter((n) => n && !/[.?!]$/.test(n) && n.split(/\s+/).length <= 4);
}
const plain = (text) => text.replace(/\r/g, '')
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[([^\]]+)\]\((?:[^()]|\([^)]*\))*\)/g, '$1')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/^[ \t]*\|?[ \t:|-]*-{3,}[ \t:|-]*\|?[ \t]*$/gm, '')
  .replace(/^[ \t]*\|(.*)\|[ \t]*$/gm, (m, row) => row.split('|').map((c) => c.trim()).join(' · '))
  .replace(/^\s{0,3}#{1,6}\s+/gm, '')
  .replace(/^\s{0,3}>\s?/gm, '')
  .replace(/^[ \t]*[-*_]{3,}[ \t]*$/gm, '')
  .replace(/\*\*|__|`/g, '')
  .replace(/^(\s*)[*•]\s+/gm, '$1- ')
  .replace(/[ \t]+\n/g, '\n')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

/* 답을 포대에 담는다 */
function pour(answer) {
  current = answer;
  grain.textContent = ''; glyphs = []; parts = [];
  grain.classList.toggle('fade', calm);
  const names = [...new Set(answer.pasted ? [...dict.keys(), ...guessNames(answer.raw)] : answer.names)].sort((a, b) => b.length - a.length);
  // 붙여 넣은 답에는 GenRank.com 출처를 붙이지 않는다
  note.textContent = answer.pasted ? '붙여 넣은 답' : noteHome.text;
  if (noteHome.href) { if (answer.pasted) note.removeAttribute('href'); else note.setAttribute('href', noteHome.href); }
  const read = el('p', 'sr'); read.textContent = answer.text; grain.append(read);
  const show = el('div'); show.setAttribute('aria-hidden', 'true');
  for (const block of answer.text.split(/\n{2,}/)) {
    const p = el('p');
    const lines = block.split('\n');
    lines.forEach((line, li) => {
      for (const tk of tokens(line, names)) {
        let host = p;
        if (tk.t !== 'ch') { host = p.appendChild(el('span', tk.t)); if (tk.name) host.dataset.name = tk.name; }
        for (const ch of tk.text) {
          if (/\s/.test(ch)) { host.append(ch); continue; }
          const c = el('span', 'c'); c.textContent = ch; host.append(c);
          glyphs.push({ el: c, host, kind: tk.t === 'ch' ? 0 : tk.t === 'nm' ? 1 : 2 });
        }
      }
      if (li < lines.length - 1) p.append(el('br'));
    });
    show.append(p);
  }
  grain.append(show);
  grain.hidden = false; yieldBox.hidden = true; paste.hidden = true;
  Object.assign(S, { phase: 'full', front: 0, queue: [], qi: 0, armed: false, still: 0, energy: 0, step: 0, weight: glyphs.length });
  weightOut.textContent = comma(S.weight);
  say();
}

/* 아래 띠의 안내말과 단추 */
function say() {
  blowText.textContent = S.phase === 'done' ? '다시' : S.mode === 'mic' && wind.on ? '그만' : '불기';
  blowBtn.classList.toggle('listening', wind.on);
  nomic.textContent = S.mode === 'mic' ? '마이크 없이 불기' : '마이크로 불기';
  let t;
  if (S.phase === 'full') {
    if (S.mode === 'tap') t = S.denied ? '마이크를 쓸 수 없어 단추로 붑니다.' : '단추를 누르면 바람이 붑니다.';
    else t = wind.on ? '듣고 있습니다. 후 부세요.' : '단추를 누르고 마이크에 후 부세요.';
  } else if (S.phase === 'blowing') t = '계속 부세요.';
  else if (S.phase === 'bare') t = '이름과 숫자만 남았습니다.';
  else if (S.phase === 'yield') t = S.step === 0 ? '더 세게 불면 한 톨짜리가 날아갑니다.' : '한 번 더 세게 불면 두 톨짜리도 날아갑니다.';
  else t = '다 불었습니다.';
  hint.textContent = t;
}

/* 바람이 닿는 순서를 정한다. 숨은 화면 아래 가운데에서 위로 퍼진다 */
function beginBlow() {
  const sy = scrollY, bar = $('.bar').offsetHeight;
  const ox = innerWidth / 2, oy = sy + innerHeight - bar;
  for (const g of glyphs) {
    const r = g.el.getBoundingClientRect();
    g.x = r.left + r.width / 2; g.y = r.top + r.height / 2 + sy;
    g.d = Math.hypot((g.x - ox) * 0.5, g.y - oy) + Math.random() * 46;
  }
  const cs = getComputedStyle(grain);
  S.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  S.queue = glyphs.filter((g) => g.kind !== 2).sort((a, b) => a.d - b.d);
  S.speed = Math.max(1150, (S.queue.length ? S.queue[S.queue.length - 1].d : 0) / 2.4);
  S.qi = 0; S.front = 0; S.phase = 'blowing';
  say();
}

function spawn(ch, x, y, w, color) {
  if (calm || parts.length > 1100) return;
  if (y < -40 || y > innerHeight + 40) return;
  let dx = x - innerWidth / 2, dy = y - (innerHeight + 40);
  const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
  const sp = 120 + 380 * w + Math.random() * 160;
  parts.push({ ch, x, y, color, vx: dx * sp + (Math.random() - 0.5) * 240, vy: dy * sp - Math.random() * 110,
    rot: (Math.random() - 0.5) * 0.5, vr: (Math.random() - 0.5) * 16, m: 0.7 + Math.random() * 0.7,
    life: 0, ttl: 1.1 + Math.random() * 1.1, seed: Math.random() * 6.28 });
}

function release(g, w) {
  if (g.kind === 0) { g.el.classList.add('gone'); S.weight--; spawn(g.el.textContent, g.x, g.y - scrollY, w, HUSK); }
  else g.host.classList.add('bare');
}

/* 날아가는 글자를 그린다. 바람이 부는 동안은 계속 밀리고, 멎으면 느려지며 가라앉는다 */
function fit() {
  const d = Math.min(2, devicePixelRatio || 1);
  air.width = Math.round(innerWidth * d); air.height = Math.round(innerHeight * d); air.dataset.d = d;
}
function draw(dt, t, w) {
  const d = +air.dataset.d || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, air.width, air.height);
  if (!parts.length) return;
  ctx.font = S.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const ox = innerWidth / 2, oy = innerHeight + 40, drag = Math.exp(-1.6 * dt);
  let n = 0, color = '';
  for (const p of parts) {
    p.life += dt;
    if (p.life >= p.ttl || p.y < -60 || p.x < -60 || p.x > innerWidth + 60 || p.y > innerHeight + 60) continue;
    const dx = p.x - ox, dy = p.y - oy, len = Math.hypot(dx, dy) || 1;
    const push = 1500 * w * p.m, gust = 0.3 + w;
    p.vx = (p.vx + (dx / len * push + Math.sin(t * 7 + p.seed) * 260 * gust) * dt) * drag;
    p.vy = (p.vy + (dy / len * push + Math.cos(t * 5 + p.seed * 1.7) * 120 * gust + 70) * dt) * drag;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.rot += p.vr * dt * (0.35 + Math.hypot(p.vx, p.vy) / 500);
    const k = p.life / p.ttl, s = d * (1 - 0.4 * k), c = Math.cos(p.rot) * s, sn = Math.sin(p.rot) * s;
    ctx.globalAlpha = Math.min(1, (1 - k) * 2.2);
    if (p.color !== color) ctx.fillStyle = color = p.color;
    ctx.setTransform(c, sn, -sn, c, p.x * d, p.y * d);
    ctx.fillText(p.ch, 0, 0);
    parts[n++] = p;
  }
  parts.length = n;
  ctx.globalAlpha = 1;
}

/* 남은 이름을 한데 모은다 */
function numbersByName() {
  const map = new Map();
  for (const p of grain.querySelectorAll('div > p')) {
    let name = null;
    for (const e of p.querySelectorAll('.nm, .num')) {
      if (e.classList.contains('nm')) { name = e.dataset.name; if (!map.has(name)) map.set(name, []); }
      else if (name) { const list = map.get(name), v = e.textContent.trim(); if (list.length < 5 && !list.includes(v)) list.push(v); }
    }
  }
  return map;
}

function saidText(n) {
  const panel = data.panel;
  return n === panel ? `${count(panel)} 곳 모두 불렀습니다` : `${count(panel)} 곳 가운데 ${count(n)} 곳이 불렀습니다`;
}

function weigh() {
  let n = 0;
  for (const li of rows.querySelectorAll('li:not(.away)')) n += (li.querySelector('.name').textContent + (li.querySelector('.nums')?.textContent || '')).replace(/[\s·]/g, '').length;
  S.weight = n; weightOut.textContent = comma(n);
}

function gather() {
  S.phase = 'yield';
  const inText = numbersByName();
  const listed = current.pasted ? [...inText.keys()] : current.names;
  const found = listed.map((name, i) => ({ name, nums: inText.get(name) || [], i, ...(dict.get(name) || {}) }));
  found.sort((a, b) => (b.said || 0) - (a.said || 0) || a.i - b.i);
  const from = new Map(), y0 = scrollY;
  for (const e of grain.querySelectorAll('.nm')) {
    if (from.has(e.dataset.name)) continue;
    const r = e.getBoundingClientRect();
    from.set(e.dataset.name, { x: r.left, y: r.top + y0, size: parseFloat(getComputedStyle(e).fontSize) });
  }
  rows.textContent = '';
  for (const f of found) {
    const li = el('li'); li.dataset.said = f.said || 0;
    const head = el('div', 'head');
    const title = el(f.url ? 'a' : 'span', 'name'); title.textContent = f.name;
    if (f.url) { title.href = f.url; title.rel = 'noopener'; }
    head.append(title);
    if (f.said) {
      // 쌀알 한 톨이 그 이름을 부른 AI 한 곳이다
      const g = el('span', 'grains'); g.setAttribute('aria-hidden', 'true');
      for (let k = 0; k < data.panel; k++) { const dot = el('i', k < f.said ? 'on' : ''); dot.style.setProperty('--i', k); g.append(dot); }
      const sr = el('span', 'sr'); sr.textContent = saidText(f.said);
      head.append(g, sr);
    }
    li.append(head);
    if (f.nums.length) { const b = el('div', 'nums'); b.textContent = f.nums.join(' · '); li.append(b); }
    rows.append(li);
  }
  legend.hidden = !found.some((f) => f.said);
  rows.classList.add('hold');
  yieldBox.hidden = false; grain.hidden = true;
  const top = $('#sack').getBoundingClientRect().top + scrollY - 12;
  if (scrollY > top) scrollTo(0, top);

  const names = [...rows.querySelectorAll('.name')];
  weigh();
  S.armed = false; S.still = 0; S.energy = 0; S.step = 0;
  stageSay(); say();
  live.textContent = names.length ? `이름 ${count(names.length)} 개가 남았습니다.` : '남은 이름이 없습니다.';

  const done = () => rows.classList.remove('hold');
  if (calm || !names.length) return done();
  let left = names.length;
  names.forEach((e, i) => {
    const f = from.get(e.textContent), r = e.getBoundingClientRect();
    if (!f) { if (!--left) done(); return; }
    const size = parseFloat(getComputedStyle(e).fontSize), fly = el('span', 'fly');
    fly.textContent = e.textContent; fly.style.fontSize = size + 'px';
    document.body.append(fly);
    const a = fly.animate(
      [{ transform: `translate(${f.x}px, ${f.y - scrollY}px) scale(${f.size / size})` }, { transform: `translate(${r.left}px, ${r.top}px) scale(1)` }],
      { duration: 560 + i * 60, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'forwards' });
    a.onfinish = a.oncancel = () => { fly.remove(); if (!--left) done(); };
  });
}

function stageSay() {
  const n = (k) => rows.querySelectorAll(`li[data-said="${k}"]:not(.away)`).length;
  const all = rows.querySelectorAll('li:not(.away)').length;
  if (!all) { stage.textContent = current.pasted ? '아는 이름이 없었습니다. 굵게 쓴 말과 목록 머리말, 이 질문에서 AI들이 부른 이름만 남길 수 있습니다.' : '이 답에는 이름이 하나도 없었습니다.'; S.phase = 'done'; }
  else if (S.step === 0 && n(1)) stage.textContent = `더 세게 불면 한 곳만 부른 이름 ${count(n(1))} 개가 날아갑니다.`;
  else if (S.step <= 1 && n(2)) { S.step = 1; stage.textContent = `한 번 더 세게 불면 두 곳만 부른 이름 ${count(n(2))} 개도 날아갑니다.`; }
  else { stage.textContent = rows.querySelector('li[data-said="0"]') ? '남은 이름입니다.' : '여러 곳이 함께 부른 이름만 남았습니다.'; S.phase = 'done'; }
}

function drop(k) {
  const gone = [...rows.querySelectorAll(`li[data-said="${k}"]`)];
  for (const li of gone) li.classList.add('away');
  weigh();
  live.textContent = `${count(k)} 곳만 부른 이름 ${count(gone.length)} 개가 날아갔습니다.`;
  if (navigator.vibrate) navigator.vibrate(14);
  // 날아갈 이름이 아래 띠에 가려 있으면 먼저 보이는 자리로 올린다
  const low = gone[gone.length - 1].getBoundingClientRect().bottom - (innerHeight - $('.bar').offsetHeight - 10);
  if (low > 0 && !calm) { scrollBy({ top: low, behavior: 'smooth' }); setTimeout(() => scatter(gone), 300); }
  else scatter(gone);
}

function scatter(gone) {
  const cs = getComputedStyle(gone[0].querySelector('.name'));
  S.font = `700 ${cs.fontSize} ${cs.fontFamily}`;
  for (const li of gone) {
    const name = li.querySelector('.name'), r = name.getBoundingClientRect(), text = [...name.textContent];
    const step = r.width / text.length;
    text.forEach((ch, i) => { if (ch.trim()) spawn(ch, r.left + step * (i + 0.5), r.top + r.height / 2, 1, RICE); });
    li.classList.add('flown');
    if (calm) { li.remove(); continue; }
    const h = li.getBoundingClientRect().height;
    li.animate([{ height: h + 'px' }, { height: 0, paddingTop: 0, paddingBottom: 0 }], { duration: 420, delay: 140, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'forwards' }).onfinish = () => li.remove();
  }
  kick();
}

// 센 숨 한 번에 한 단계씩만 넘어간다. 다음 단계는 숨을 고른 뒤 다시 불어야 한다
function harder() {
  if (S.energy < 0.3) return;
  const k = S.step + 1;
  if (rows.querySelector(`li[data-said="${k}"]:not(.away)`)) drop(k);
  S.step = k; S.armed = false; S.still = 0; S.energy = 0;
  stageSay(); say();
}

/* 한 장면씩 */
function tick(t) {
  const dt = Math.min(0.05, (t - S.last) / 1000 || 0.016); S.last = t;
  let w = wind.on ? wind.read() : 0;
  const target = S.holding || t < S.puffUntil ? 0.85 : 0;
  S.tapW += (target - S.tapW) * (target > S.tapW ? 0.25 : 0.1);
  if (S.tapW < 0.01) S.tapW = 0;
  w = Math.max(w, S.tapW);
  root.style.setProperty('--w', w.toFixed(3));

  if (S.phase === 'full' && w > 0.08) beginBlow();
  if (S.phase === 'blowing') {
    S.front += w * S.speed * dt;
    const before = S.qi;
    while (S.qi < S.queue.length && S.queue[S.qi].d < S.front) release(S.queue[S.qi++], w);
    weightOut.textContent = comma(S.weight);
    if (S.qi > before && navigator.vibrate && t - S.buzz > 90) { S.buzz = t; navigator.vibrate(5); }
    if (S.qi >= S.queue.length) { S.phase = 'bare'; S.bareAt = t; say(); if (navigator.vibrate) navigator.vibrate(18); }
  } else if (S.phase === 'bare') {
    if (t - S.bareAt > 950 && parts.length < 40) gather();
  } else if (S.phase === 'yield') {
    if (!S.armed) { S.still = w < 0.12 ? S.still + dt : 0; if (S.still > 0.25) S.armed = true; }
    else if (w > 0.45) { S.energy += (w - 0.25) * dt; harder(); }
  }
  draw(dt, t / 1000, w);

  const need = wind.on || S.tapW > 0 || S.holding || t < S.puffUntil || parts.length || S.phase === 'bare' || (S.phase === 'yield' && !S.armed);
  if (need) requestAnimationFrame(tick); else { S.running = false; root.style.setProperty('--w', '0'); }
}

// 주소 끝에 #debug 를 붙이면 마이크가 잰 값을 안내말 자리에 보여 준다. 실제 휴대폰에서 문턱을 맞출 때 쓴다
if (location.hash === '#debug') {
  window.__hoo = { wind, S };
  setInterval(() => { const d = wind.debug; if (wind.on && d) hint.textContent = `크기 ${d.rms.toFixed(3)} 문턱 ${d.thr.toFixed(3)} 낮은 ${d.lowShare.toFixed(2)} 고른 ${d.flat.toFixed(2)}`; }, 150);
}

function kick() { if (!S.running) { S.running = true; S.last = performance.now(); requestAnimationFrame(tick); } }

/* 단추들 */
blowBtn.addEventListener('click', async () => {
  if (S.phase === 'done') { pour(current); return; }
  if (S.phase === 'empty') { $('#paste-box').focus(); return; }
  if (S.mode === 'tap') { S.puffUntil = performance.now() + 1100; kick(); return; }
  if (wind.on) { wind.stop(); say(); return; }
  try { await wind.start(); } catch { S.mode = 'tap'; S.denied = true; S.puffUntil = performance.now() + 1100; }
  say(); kick();
});
blowBtn.addEventListener('pointerdown', () => { if (S.mode === 'tap' && S.phase !== 'done') { S.holding = true; kick(); } });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) blowBtn.addEventListener(ev, () => { S.holding = false; });

nomic.addEventListener('click', () => {
  if (S.mode === 'mic') { if (wind.on) wind.stop(); S.mode = 'tap'; } else { S.mode = 'mic'; S.denied = false; }
  say();
});

$('#refill').addEventListener('click', () => { pour(current); $('#sack').focus({ preventScroll: true }); });
$('#copy').addEventListener('click', async (e) => {
  const text = [...rows.querySelectorAll('li:not(.away) .name')].map((n) => n.textContent).join('\n');
  try { await navigator.clipboard.writeText(text); e.target.textContent = '복사했습니다'; }
  catch { e.target.textContent = '복사하지 못했습니다'; }
  setTimeout(() => { e.target.textContent = '이름 복사'; }, 1600);
});

$('#open-paste').addEventListener('click', () => {
  paste.hidden = false; grain.hidden = true; yieldBox.hidden = true; $('#paste-err').textContent = '';
  parts = []; Object.assign(S, { phase: 'empty', weight: 0 }); weightOut.textContent = '0'; hint.textContent = '받은 답을 붙여 넣고 포대에 담으세요.';
  $('#paste-box').focus();
});
$('#close-paste').addEventListener('click', () => { paste.hidden = true; show(at); });
paste.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('#paste-box').value.trim();
  if (!text) { $('#paste-err').textContent = '붙여 넣은 글이 없습니다. 받은 답을 붙여 넣은 뒤 다시 눌러 주세요.'; return; }
  whoName.textContent = '내가 받은 답'; whoCount.textContent = '';
  pour({ label: '내 답', pasted: true, raw: text, text: plain(text) });
  $('#sack').focus({ preventScroll: true });
});

addEventListener('resize', () => { fit(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && wind.on) { wind.stop(); say(); } });

/* 답한 곳을 넘겨 본다 */
const whoName = $('#who-name'), whoCount = $('#who-count');
let at = 0;
function show(i) {
  at = (i + data.answers.length) % data.answers.length;
  const a = data.answers[at];
  whoName.textContent = a.label; whoCount.textContent = `${at + 1}/${data.answers.length}`;
  pour(a);
}
$('#who-prev').addEventListener('click', () => { show(at - 1); live.textContent = `${data.answers[at].label}의 답입니다.`; });
$('#who-next').addEventListener('click', () => { show(at + 1); live.textContent = `${data.answers[at].label}의 답입니다.`; });

/* 시작 */
async function start() {
  fit();
  // 마이크를 쓸 수 없는 자리에서는 처음부터 단추로 분다
  if (!navigator.mediaDevices?.getUserMedia || (document.featurePolicy && !document.featurePolicy.allowsFeature('microphone'))) {
    S.mode = 'tap'; S.denied = true; nomic.hidden = true;
  }
  const { slug, root: base = '' } = document.documentElement.dataset;
  try {
    const res = await fetch(`${base}data/q/${slug}.json`);
    if (!res.ok) throw new Error(res.status);
    data = await res.json();
  } catch {
    hint.textContent = '답을 불러오지 못했습니다. 화면을 새로 고쳐 주세요.';
    blowBtn.disabled = true;
    return;
  }
  for (const a of data.answers) a.text = plain(a.text);
  dict = new Map(data.names.map((n) => [n.name, n]));
  $('#legend-t').textContent = `한 톨은 AI 한 곳, ${count(data.panel)} 곳에 물음`;
  show(0);
}
start();
